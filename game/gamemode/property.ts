// ==== thornswood property ====
/*
  PROPERTY: CLAIMING A BUILDING, AND THE DEED THAT SAYS SO.

  Settled with Patrick on 21 September, and every sentence here is one of his:
  every building in the game is claimable, shops and halls and palaces included,
  so people can lock doors and own shops. Claiming costs nothing, and that holds
  even for a building the city owns but is not renting out: somebody can claim it
  for nothing and it becomes the city's problem to solve, which is the point. You
  may hold more than one, and disputes are the court's problem rather than the
  server's. A home and its farm are one claim. A claim lapses after two weeks.
  Claiming hands you the deed there and then, which is why it has to happen at
  the door.

  WHAT THIS BLOCK IS. It began as the claim, the deed and the lapse. Locks,
  keys and key molds (#615, #1637), the master key (#2254), the hold offices
  (#2551), rent, the drop box (#2298), beds (#1603) and the notice boards
  (#1627) have joined it since, each with its own note further down.

  WHERE THE DOOR COMES FROM. mp.onActivate is handed the door, so the door a
  person last opened is written on them and the lock key's Claim, which sends
  /claim (#1637), reads it back. That is why
  there is no proximity search here: the engine has already told us which door
  they touched, and searching for the nearest one would be a worse answer to a
  question already answered. A door touched longer ago than DOOR_MEMORY_MS does
  not count, so a /claim that reaches the server from a field claims no house.

  A DEED IS ONE RECORD. ThornswoodBookDeed, and the property it is for is the
  per-instance name on the inventory entry: Inventory::Entry in the fork carries
  an optional name, serialised by name in Inventory.h, so one book becomes 'Deed
  to Breezehome' in one pack and 'Deed to Honeyside' in another. 852 buildings,
  one record.

  THE SERVER KEEPS ITS OWN RECORD of every claim it made, in private/property.json
  (registerPath, #541),
  and that record is what decides who holds a building. The deed in somebody's
  pack is the thing that can be stolen; it is not the register. A book somebody
  renamed by hand is not a deed, because the server never issued it.
*/
(function () {
  'use strict';
  var g = globalThis;
  function plog() {
    var a = Array.prototype.slice.call(arguments);
    a.unshift('[property]');
    console.log(a.join(' '));
  }

  /* The deed record. One for the whole game; see the block comment. */
  var DEED = '15493:Thornswood-Content.esp';
  // #4302. The test house is just the door and bed, never the whole
  // QASmoke cell, its other containers or the land under the farm plots.
  var ROOM_HOUSE = 'testroom-house';

  /*
    How long after opening a door /claim still means that door. A minute.

    INVENTED, and the argument is that it is long enough to open a door, read
    what the server said and type six characters, and short enough that a door
    opened on the way past cannot be claimed from the other side of a town.
  */
  var DOOR_MEMORY_MS = 60000;

  /* Where the last door somebody touched is written. Invisible to everybody:
     nothing on the client reads it and nobody standing next to you has any
     business knowing which doors you have been trying. */
  var DOOR_PROPERTY = 'thornswoodDoor';

  /*
    THE LINE AT THE DOOR (#1637). Patrick, 4 October: no chat commands for
    anything people do. So the door you just opened says what the lock key
    will do there, and the key does it: Claim when nobody holds the building,
    Lock or Unlock when it is yours. The client cannot know any of that, since
    a door is one of 4,891 and the register is here, so this is written to the
    person on every door they open and again after every press, and their
    client draws the line while one of that building's doors is under the
    crosshair. Visible to its owner only, for the reason the lock list is.
  */
  var DOOR_LINE_PROPERTY = 'thornswoodDoorLine';

  /*
    THE LINE AT A CHEST (#7471), the same way: the server writes what the
    lock key will do at the container somebody is looking at, Claim this
    chest or nothing, and their client draws it while that container is
    under the crosshair. Visible to its owner only. See STORAGE below.
  */
  var STORAGE_LINE_PROPERTY = 'thornswoodStorageLine';

  // The longest name staff give a building, a farm or a chest.
  var NAME_CHARS = 40;

  function ready() {
    try {
      mp.makeProperty(DOOR_PROPERTY, {
        isVisibleByOwner: false, isVisibleByNeighbors: false,
        updateOwner: '', updateNeighbor: ''
      });
    } catch (e) { /* already made by a previous load. harmless. */ }
    try {
      mp.makeProperty(BENCH_PROPERTY, {
        isVisibleByOwner: false, isVisibleByNeighbors: false,
        updateOwner: '', updateNeighbor: ''
      });
    } catch (e) { }
    try {
      /*
        Visible to its owner and to nobody else: which buildings are yours is
        nobody else's business. The script cannot be changed once the
        property is made, so a changed ownScript needs a server restart,
        which a deploy is.
      */
      mp.makeProperty(OWN_PROPERTY, {
        isVisibleByOwner: true, isVisibleByNeighbors: false,
        updateOwner: ownScript(), updateNeighbor: ''
      });
    } catch (e) { }
    try {
      mp.makeProperty(DOOR_LINE_PROPERTY, {
        isVisibleByOwner: true, isVisibleByNeighbors: false,
        updateOwner: doorLineScript(), updateNeighbor: ''
      });
    } catch (e) { }
    try {
      mp.makeProperty(STORAGE_LINE_PROPERTY, {
        isVisibleByOwner: true, isVisibleByNeighbors: false,
        updateOwner: storageLineScript(), updateNeighbor: ''
      });
    } catch (e) { /* already made by a previous load. harmless. */ }
  }

  /*
    TWO WEEKS, AND IT IS THE FARM'S NUMBER RATHER THAN A SECOND ONE.

    Patrick settled two weeks for property on 21 September and
    TUNING.farming.claimLapseDays has read 14 since farming was built. A home and
    its farm are one claim, so two numbers that are meant to be the same number
    would be a bug waiting for somebody to move one of them. This reads the
    farming one, and falls back to 14 only when the progression block is not
    loaded at all.
  */
  function lapseDays() {
    var P = g.__thornswoodProgression;
    try {
      var n = P.TABLE.tuning.farming.claimLapseDays;
      if (typeof n === 'number' && n > 0) { return n; }
    } catch (e) { }
    return 14;
  }

  // ----------------------------------------------------------- the register --

  function registerPath() {
    // In the private folder, not data. Issue #541, 25 September: the
    // resources server hands anything under data to anybody who asks, and
    // every record here carries the profile id of the person it belongs to,
    // which is what the door checks. Measured the same day: the live
    // property.json answered 200 on port 3000. The door list moved for the
    // same reason (privDir, above). Nothing is read from data: the alpha
    // carries no data over a change (#3094).
    var privDir = 'private';
    try {
      var cfg = JSON.parse(require('fs').readFileSync('server-settings.json', 'utf8'));
      if (cfg && cfg.privDir) { privDir = String(cfg.privDir); }
    } catch (e) { }
    return require('path').join(privDir, 'property.json');
  }

  // -- store: read and write (#4529), begin --
  /*
    ONE WAY A STORE'S FILE IS READ AND WRITTEN (#4529). The same text is in
    the season, farming, property and furniture blocks, and
    game/tests/test-4529-store-saves.js holds the copies to it, since each block
    is lifted and run alone. Seven stores (the property register and its
    jail, bed and bench books, the season, the farm claims and the
    furniture register) were each written straight over the old file, and
    each loader read a
    file that would not parse as empty and said nothing. writeFileSync
    empties a file before it writes it, so a server stopped partway left it
    half written; the next start read nothing from it, and the next save
    wrote that nothing over everything it held.

    storeRead(file, what) is { doc } for a file that reads, { doc: null }
    for one that is not there, and { doc: null, bad } for one that is there
    and does not read: that one is said in the log with the file and why,
    and is never written over.

    storeWrite(file, text, read) has the engine write text to a new file and
    put it in the old one's place (mp.writeFileWhole, #2740), so a stop
    partway leaves the old file whole, and a program that has the old file
    open does not refuse the save, as Windows refuses node's renameSync: a
    refused save stays off the disk until something else is saved. When read
    says the file did not read, it is first renamed aside as
    <file>.unreadable-<time>, and that is said, so what it held is kept for
    staff to put right. A failure throws, for the caller to say.
  */
  function storeRead(file, what) {
    var fs = require('fs');
    var text, doc, why = '';
    try { text = fs.readFileSync(file, 'utf8'); }
    catch (e) {
      if (e && e.code === 'ENOENT') { return { doc: null, bad: '' }; }
      why = 'it could not be opened (' + ((e && e.code) || e) + ')';
    }
    if (!why) {
      try { doc = JSON.parse(String(text).replace(/^\uFEFF/, '')); }
      catch (e2) { why = 'it does not parse (' + ((e2 && e2.message) || e2) + ')'; }
    }
    if (!why && (!doc || typeof doc !== 'object')) { why = 'it holds no ' + what; }
    if (!why) { return { doc: doc, bad: '' }; }
    console.log('[thornswood] ' + file + ' could not be read: ' + why + '. This start holds no ' + what +
                ' from it, and it is never written over: the first save sets it aside as ' + file + '.unreadable-<time>');
    return { doc: null, bad: why };
  }
  function storeWrite(file, text, read) {
    var fs = require('fs');
    fs.mkdirSync(require('path').dirname(file), { recursive: true });
    if (read && read.bad) {
      if (fs.existsSync(file)) {
        var aside = file + '.unreadable-' + Date.now();
        fs.renameSync(file, aside);
        console.log('[thornswood] ' + file + ' did not read at this start (' + read.bad + '), so it is kept as ' +
                    aside + ' and a new one is written');
      }
      read.bad = '';
    }
    mp.writeFileWhole(file, text);
  }
  // -- store: read and write (#4529), end --

  // The register as it was read at this start (#4529); every part of it is rebuilt from this.
  var registerRead = storeRead(registerPath(), 'property register');

  // Only the inventory-bearing parts use plugin descriptors. A plain form
  // from Skyrim.esm already has a fixed load-order slot.
  function keepPropertyItems(doc) {
    var result = {};
    ['dropbox', 'notices', 'debits', 'owing', 'lost'].forEach(function (key) {
      var value = doc[key];
      result[key] = hasNumericPluginIds(value) ? packIds(mp, value, 'out', 'property ' + key) : value;
    });
    return result;
  }
  function hasNumericPluginIds(value) {
    if (!value || typeof value !== 'object') { return false; }
    if (typeof value.baseId === 'number' && (value.baseId >= 0x01000000 ||
        value.enchantmentId >= 0x01000000 || value.poisonId >= 0x01000000 ||
        value.made || value.madeEnchantment || value.madePoison)) { return true; }
    return Object.keys(value).some(function (key) { return hasNumericPluginIds(value[key]); });
  }

  // Convert before any player can add new entries under a changed order.
  if (registerRead.doc) {
    try {
      var keptItems = keepPropertyItems(registerRead.doc);
      if (Object.keys(keptItems).some(function (key) { return keptItems[key] !== registerRead.doc[key]; })) {
        var migrated = Object.assign({}, registerRead.doc, keptItems);
        mp.writeFileWhole(registerPath(), JSON.stringify(migrated, null, 1));
        registerRead.doc = migrated;
      }
    } catch (e) { plog('could not upgrade property inventory:', e); }
  }

  function propertyBase(base) {
    return (Number.isInteger(base) && base > 0) || base === 'made' ||
      (typeof base === 'string' && /^[0-9a-f]{1,6}:[^:]+$/i.test(base));
  }
  function boxGold(base) {
    return base === GOLD_ID || (typeof base === 'string' && idOf(base) === GOLD_ID);
  }

  function recoverPropertyItem(entry) {
    if (typeof entry.baseId === 'number' && typeof entry.enchantmentId !== 'string' &&
        typeof entry.poisonId !== 'string') { return entry; }
    try {
      var decoded = packIds(mp, [entry], 'in', 'property register')[0];
      if (!decoded || !Number.isInteger(decoded.baseId) || decoded.baseId <= 0) { return null; }
      // A stolen mark from a forgotten plugin goes and the item stays (#9080).
      var complete = PACK_ID_KEYS.every(function (key) {
        return key === 'owner' || entry[key] === undefined || decoded[key] !== undefined;
      });
      return complete ? decoded : null;
    } catch (e) { /* A missing plugin means this entry stays in the register. */ }
    return null;
  }

  /*
    The register off disk, rebuilt field by field rather than trusted whole.

    Same discipline as the farming block's claims and for the same reason: a
    record that goes back out through JSON.stringify must not be able to carry a
    function, a prototype member or anything else that was never a claim.
    '__proto__' is skipped by name, because assigning to it on a plain object
    sets the prototype rather than a key.
  */
  function load() {
    var out = {};
    var raw = registerRead.doc;
    if (!raw) { return out; }
    var held = (raw && typeof raw === 'object' && raw.claims &&
                typeof raw.claims === 'object') ? raw.claims : {};
    var kept = 0, dropped = 0;
    for (var k in held) {
      if (!Object.prototype.hasOwnProperty.call(held, k)) { continue; }
      if (k === '__proto__') { continue; }
      var c = held[k];
      if (!c || typeof c !== 'object') { dropped++; continue; }
      var by = Number(c.by) || 0;
      var at = Number(c.at) || 0;
      var touched = Number(c.touched) || at;
      if (!by || !at) { dropped++; continue; }
      /*
        THREE FIELDS THAT WERE WRITTEN AND NEVER READ BACK, AND A RESTART ATE
        ALL THREE.

        save() writes the whole claim object, so locked, ground and rent were
        on disk the whole time. This rebuilt each row field by field, which is
        the right discipline and the reason nothing malformed ever gets in, and
        it only ever copied four of them. So every deploy and every restart
        silently unlocked every locked house, broke every home-and-farm link
        back into two claims, and wiped every rent record and the arrears with
        it. Nothing said a word, because a claim with no lock is a perfectly
        valid claim.

        Found by the audit of 21 September. Each one is rebuilt rather than
        trusted, the same as the four above: ground has to look like ground,
        and a rent row has to be four numbers. The lock is no longer the
        register's: the server keeps it on the doors themselves, over a
        restart too (#9062), so a locked field on disk is not read.
      */
      var row = { by: by, name: String(c.name || 'somebody'), at: at, touched: touched };

      // Ground is a cell descriptor and a point in it, or it is not ground.
      if (c.ground && typeof c.ground === 'object' && c.ground.cell &&
          Object.prototype.toString.call(c.ground.pos) === '[object Array]' &&
          c.ground.pos.length === 3) {
        row.ground = { cell: String(c.ground.cell),
                       pos: [Number(c.ground.pos[0]) || 0,
                            Number(c.ground.pos[1]) || 0,
                            Number(c.ground.pos[2]) || 0] };
      } else if (typeof c.ground === 'string' && c.ground) {
        // The farming block's own shape, which is a plot key.
        row.ground = c.ground;
      }

      // Rent is an amount, a period, what is owed and when it was last counted.
      if (c.rent && typeof c.rent === 'object') {
        var amount = Number(c.rent.amount) || 0;
        if (amount > 0) {
          row.rent = { amount: amount,
                       everyDays: Number(c.rent.everyDays) || 7,
                       owed: Number(c.rent.owed) || 0,
                       since: Number(c.rent.since) || at };
        }
      }

      // The master key cut for this holding (#2254): whose and which number.
      if (c.master && typeof c.master === 'object' && Number(c.master.for) > 0 &&
          Number(c.master.no) > 0) {
        row.master = { for: Number(c.master.for), no: Number(c.master.no) };
      }
      if (Number.isSafeInteger(c.deed) && c.deed > 0) { row.deed = c.deed; }
      // The key mold pressed for this holding (#4837): whose and which number.
      if (c.mold && typeof c.mold === 'object' && Number(c.mold.for) > 0 &&
          Number.isSafeInteger(Number(c.mold.no)) && Number(c.mold.no) > 0) {
        row.mold = { for: Number(c.mold.for), no: Number(c.mold.no) };
      }
      // A steward's grant (#6894): who granted it and when, or it is the holder's own claim.
      if (c.granted && typeof c.granted === 'object' && Number(c.granted.by) > 0) {
        row.granted = { by: Number(c.granted.by), name: String(c.granted.name || 'somebody'),
                        at: Number(c.granted.at) || at };
      }
      // How long the place is kept up for (#4564): one time, or the week from the claim.
      if (c.upkeep && typeof c.upkeep === 'object' && Number(c.upkeep.until) > 0) {
        row.upkeep = { until: Number(c.upkeep.until) };
      }
      // A faction's base (#8110): the faction that holds it. See A FACTION'S BASE.
      if (typeof c.faction === 'string' && /^[^\n]{1,96}$/.test(c.faction)) {
        row.faction = c.faction;
        // A base in a tier copy has no door to keep its lock on, so the
        // register keeps it (A FACTION'S BASE IN A TIER COPY, #9587).
        if (c.locked === true) { row.locked = true; }
      }
      // Days staff added (Add days on the Claims page): it cannot lapse before then.
      if (Number.isSafeInteger(c.stays) && c.stays > 0) { row.stays = c.stays; }

      out[k] = row;
      kept++;
    }
    if (dropped) { plog('dropped', dropped, 'row(s) that were not claims'); }
    plog('read', kept, 'claim(s)');
    return out;
  }

  function save(durable) {
    keptLetters = null;
    try {
      // Dev's board and box belong to the station book alongside its benches.
      var townBoards = boards;
      if (boards && boards.testroom) {
        townBoards = Object.assign({}, boards);
        delete townBoards.testroom;
      }
      var doc = { claims: claims, arrears: arrears, funds: funds, notices: notices, boards: townBoards, steps: steps,
        masters: masterCut, molds: moldCut, deedCut: deedCut, dropbox: dropbox, word: wordBook, debits: debits, boardFees: boardFees, boardFeeShares: boardFeeShares,
        owing: owing, storage: storage, emptied: emptied, rideJourneys: rideJourneys, names: givenNames, lockCuts: lockCuts, courtBook: courtBook, lost: lostBook };
      var text = JSON.stringify(Object.assign(doc, keepPropertyItems(doc)), null, 1);
      if (durable === true) {
        if (registerRead.bad) { throw new Error('the property register could not be read at startup'); }
        var file = registerPath();
        require('fs').mkdirSync(require('path').dirname(file), { recursive: true });
        mp.writeFileWhole(file, text);
      } else {
        storeWrite(registerPath(), text, registerRead);
      }
      return true;
    } catch (e) {
      plog('could not write the register:', e);
      return false;
    }
  }

  // What staff named a building (Rename on the Claims page), and how many times its locks were changed.
  var givenNames = loadPlain('names', function (v) { return typeof v === 'string' && v.length > 0 && v.length <= NAME_CHARS; });
  var lockCuts = loadPlain('lockCuts', function (v) { return Number.isSafeInteger(v) && v > 0; });
  var claims = load();
  var deedCut = loadDeedCut();
  var arrears = loadArrears();
  var masterCut = loadMasterCut();
  var moldCut = loadMoldCut();
  var wordBook = loadWord();
  // Read with the rest, before anything can save, so no write leaves them out (#4901).
  var debits = loadDebits();
  // And what is owed into a pack (#4258), for the same reason.
  var owing = loadOwing();
  // And the storage people claimed (#7471), for the same reason.
  var storage = loadStorage();
  // And the chests emptied back to whoever claimed them. See WHOSE STORAGE A HOUSE'S IS.
  var emptied = loadPlain('emptied', function (v) { return typeof v === 'string' && v.length > 0; });
  // And every court's gold and the taxes owed to it, for the same reason. See A COURT'S GOLD.
  var courtBook = loadCourtBook();
  // And what people had in a city that fell (#10494), for the same reason. See WHAT PEOPLE HAD IN A CITY THAT FELL.
  var lostBook = loadLost();

  function loadPlain(key, right) {
    var out = {}, src = registerRead.doc && registerRead.doc[key];
    if (!src || typeof src !== 'object') { return out; }
    for (var b in src) {
      if (Object.prototype.hasOwnProperty.call(src, b) && b !== '__proto__' && right(src[b])) { out[b] = src[b]; }
    }
    return out;
  }
  function loadDeedCut() {
    var saved = registerRead.doc && registerRead.doc.deedCut;
    var top = Number.isSafeInteger(saved) && saved > 0 ? saved : 0;
    for (var building of Object.keys(claims)) {
      top = Math.max(top, claims[building].deed || 0);
    }
    return top;
  }

  /*
    RENT STILL OWED BY SOMEBODY WHO NO LONGER HOLDS THE PLACE (#3893), from
    the register's arrears key: by building, one row a person, with the
    profile, the character's name, the gold and when it was first owed.

    Rent owed was a field of the claim and nothing else, so the deed
    presented at the door, which writes the building a new claim, ended the
    debt with the old one. Patrick, 27 Oct: the debt stays owed by whoever
    owed it, and the new holder starts at nothing owed. So what the old
    holder owed moves here, beside the claims rather than inside one,
    because a claim can end or be written again and a debt is a person's.
    The drop box pays it (boxPutGold) and so does a steward's Rent paid
    (rentPaid), and the steward sees it at the door on the Office tab.

    Rebuilt row by row the way the claims are: a row that is not a debt is
    dropped and counted.
  */
  function loadArrears() {
    var out = {};
    var raw = registerRead.doc;
    if (!raw) { return out; }
    var src = (raw && raw.arrears && typeof raw.arrears === 'object') ? raw.arrears : {};
    var kept = 0, dropped = 0;
    for (var b in src) {
      if (!Object.prototype.hasOwnProperty.call(src, b) || b === '__proto__') { continue; }
      var list = Object.prototype.toString.call(src[b]) === '[object Array]' ? src[b] : [];
      var rows = [];
      for (var i = 0; i < list.length; i++) {
        var r = list[i];
        var by = (r && Number(r.by)) || 0;
        var owed = (r && Number(r.owed)) || 0;
        var at = (r && Number(r.at)) || 0;
        if (!(by > 0) || !(owed > 0) || !(at > 0) || rows.some(function (x) { return x.by === by; })) {
          dropped++;
          continue;
        }
        rows.push({ by: by, name: String(r.name || 'somebody'), owed: owed, at: at });
        kept++;
      }
      if (rows.length) { out[b] = rows; }
    }
    if (dropped) { plog('dropped', dropped, 'row(s) of rent still owed that were not debts'); }
    if (kept) { plog('read', kept, 'debt(s) of rent owed by somebody who no longer holds the place'); }
    return out;
  }

  // What this person still owes on this building from before, or null.
  function arrearsRow(building, profileId) {
    if (!Object.prototype.hasOwnProperty.call(arrears, building)) { return null; }
    var list = arrears[building];
    for (var i = 0; i < list.length; i++) {
      if (list[i].by === Number(profileId)) { return list[i]; }
    }
    return null;
  }

  // Owed from before, added to whatever this person already owes here.
  function arrearsAdd(building, profileId, name, amount) {
    var n = Number(amount) || 0;
    var by = Number(profileId) || 0;
    if (!(n > 0) || !(by > 0) || building === '__proto__') { return; }
    var row = arrearsRow(building, by);
    if (row) {
      row.owed += n;
      if (name) { row.name = String(name); }
      return;
    }
    if (!Object.prototype.hasOwnProperty.call(arrears, building)) { arrears[building] = []; }
    arrears[building].push({ by: by, name: String(name || 'somebody'), owed: n, at: Date.now() });
  }

  // Paid down by up to amount; the row goes when nothing is left. Says how much it took.
  function arrearsPay(building, profileId, amount) {
    var row = arrearsRow(building, profileId);
    var n = Number(amount) || 0;
    if (!row || !(n > 0)) { return 0; }
    var take = Math.min(n, row.owed);
    row.owed -= take;
    if (row.owed <= 0) {
      arrears[building] = arrears[building].filter(function (x) { return x !== row; });
      if (!arrears[building].length) { delete arrears[building]; }
    }
    return take;
  }

  /*
    The holders' word (#2680), from the register's word key, rebuilt row by
    row the way the claims are: a row that is not a word is dropped and
    counted. See word to the holder. Plain numbers here, because this runs
    before that section's own values are set.
  */
  function loadWord() {
    var out = { list: [] };
    var raw = registerRead.doc;
    if (!raw) { return out; }
    var src = (raw && raw.word && typeof raw.word === 'object' &&
               Object.prototype.toString.call(raw.word.list) === '[object Array]') ? raw.word.list : [];
    var dropped = 0;
    for (var i = 0; i < src.length; i++) {
      var w = wordRow(src[i]);
      if (w) { out.list.push(w); } else { dropped++; }
    }
    if (dropped) { plog('word: dropped', dropped, 'row(s) of the holders\' word that were not words'); }
    if (out.list.length) { plog('word: read', out.list.length, 'word(s) for holders'); }
    return out;
  }
  function wordRow(r) {
    if (!r || typeof r !== 'object') { return null; }
    var kind = ['pick', 'deed', 'office'].indexOf(r.kind) >= 0 ? r.kind : null;
    var building = typeof r.building === 'string' ? r.building : '';
    var holder = Number(r.holder) || 0;
    var at = Number(r.at) || 0;
    var last = Number(r.last) || at;
    var due = Number(r.due) || 0;
    if (!kind || !building || building === '__proto__' || !(holder > 0) || !(at > 0) ||
        !(due > 0) || last < at) { return null; }
    var by = [];
    var rb = Object.prototype.toString.call(r.by) === '[object Array]' ? r.by : [];
    for (var b = 0; b < rb.length && by.length < 10; b++) {
      var p = Number(rb[b]) || 0;
      if (p > 0 && by.indexOf(p) === -1) { by.push(p); }
    }
    var looks = [];
    var rl = Object.prototype.toString.call(r.looks) === '[object Array]' ? r.looks : [];
    for (var j = 0; j < rl.length && looks.length < 3; j++) {
      var s = String(rl[j] || '').slice(0, 40);
      if (s && looks.indexOf(s) === -1) { looks.push(s); }
    }
    var count = Math.floor(Number(r.count)) || 1;
    return { kind: kind, building: building, holder: holder, by: by, at: at, last: last,
             count: Math.max(1, Math.min(99, count)), due: due, looks: looks,
             sent: Number(r.sent) > 0 ? Number(r.sent) : 0 };
  }

  /*
    The last number a master key was cut with (#2254), from the register. Never
    lower than any number a claim still names, so a register written before
    the counter was can never hand out a number already in somebody's pack.
    See MASTER KEYS in locks and keys.
  */
  /* The key mold counter (#4837), the same shape as the master key's. */
  function loadMoldCut() {
    var raw = registerRead.doc;
    var top = Number.isSafeInteger(raw && raw.molds) && raw.molds > 0 ? raw.molds : 0;
    for (var b in claims) {
      if (!Object.prototype.hasOwnProperty.call(claims, b)) { continue; }
      var m = claims[b] && claims[b].mold;
      if (m && m.no > top) { top = m.no; }
    }
    return top;
  }

  function loadMasterCut() {
    var top = 0;
    var raw = registerRead.doc;
    top = Number(raw && raw.masters) || 0;
    for (var b in claims) {
      if (!Object.prototype.hasOwnProperty.call(claims, b)) { continue; }
      var m = claims[b] && claims[b].master;
      if (m && m.no > top) { top = m.no; }
    }
    return top;
  }

  /*
    STEPS THAT RUN ONCE ON THE REGISTER, and the mark that each has run.
    steps.<name> is the time it ran. A step reads its mark at server start,
    runs only when the mark is missing, and writes the mark in the same save
    as what it changed, so it never runs twice and never needs a timer.
  */
  var steps = (function () {
    var out = {};
    var raw = registerRead.doc;
    if (!raw) { return out; }
    var st = (raw && raw.steps && typeof raw.steps === 'object') ? raw.steps : {};
    for (var k in st) {
      if (Object.prototype.hasOwnProperty.call(st, k) && k !== '__proto__' && Number(st[k]) > 0) {
        out[k] = Number(st[k]);
      }
    }
    return out;
  })();

  /*
    ------------------------------------------------------------ the offices

    THE HOLD OFFICES ARE DISCORD ROLES (#2551). Patrick, 15 October:
      - a Jarl's hold comes from their "Jarl of <Hold>" Discord role, and
        nobody picks a hold in the game;
      - if two accounts hold the same hold's Jarl role, neither acts as Jarl
        until staff fix it, and staff are told which accounts clash;
      - each hold has a Court ("<Hold> Court"), a Steward ("Steward of
        <Hold>", in place of the one shared steward office this block kept
        in property.json) and Guards ("Guard of <Hold>"), all Discord roles;
      - that hold's Jarl gives and takes those three, for their own hold
        only: from the bot's office panel in Discord, and here, on the Office
        page of K, where the game asks the site and the bot's account sets
        the role, so the role stays the one truth.

    So the role is the one truth for who may hold an office. The door reads
    every account's roles from the site with the other roles
    (__thornswoodOffices), this block keeps only which character of the
    account holds it (below), and officeOf is the one place anything asks.
    The seat each hold's Jarl had in law.json (#2508), the hold chosen on the
    Office tab (#2476), the stewards in property.json and the guards in
    law.json are gone; a law.json or property.json written before still
    carries them, nothing reads them, and the next write leaves them out.

    THE OFFICE IS ONE CHARACTER'S (Patrick, 16 October: "it's character
    based not account based"). A Discord role is on the account, and
    Discord has no characters, so the role says which account may hold the
    office and the law register says which one of its characters does
    (law.held: office and hold, then account, to { pid, name, at }). Only
    that character acts in the office; every other character on the
    account is ordinary. The character is set in the game, never typed:
      - the Jarl names a character on the court's pages (officeCmd), and the
        site sets the role on that character's account;
      - a role given anywhere else (the bot's office panel, staff) names
        only an account, and its holder presses Hold it on the character
        that is to hold it (/office hold); pressing it on another of the
        account's characters moves the office there.
    The role and the character cannot disagree in silence: the office needs
    both, so a role taken away ends it at once, and when the roles are read
    again (rolesRead) a record whose account no longer holds the role is
    deleted and said in the log, so a role given back later is chosen again.
    A Jarl role two accounts hold is left alone while they clash.

    NOBODY IS AN OFFICER BY BEING STAFF. An admin without the role holds no
    office: the role decides who is Jarl. Patrick's rule of 21 September,
    "admins only overlook the RP and not get involved on their admin
    characters", now holds for every office.

    A STEWARD IS NOT AN ADMIN and carries no admin power. The only thing a
    steward can do that nobody else can is end a claim, which is the city
    taking a house back. They cannot make one, cannot lock one, and cannot see
    anybody's pack.

    The ten holds are the ledgers' (HOLD_TOWN below), Raven Rock's with them
    (Patrick, 16 October: Raven Rock gets its Jarl, Court, Steward and Guard
    roles like the nine).
  */
  var OFFICE_KINDS = ['jarl', 'court', 'steward', 'guard'];
  // The three a Jarl gives and takes, and what each is called on the page.
  var OFFICE_GIVEN = { court: 'Court', steward: 'Steward', guard: 'Guard' };

  /*
    The office roles this profile's account holds, as the door read them:
    { jarl, court, steward, guard }, each a list of holds. Only for a profile
    the pass has proved, unless onRecord: a record the server already holds
    (who holds an office, whose record is still good), never a press.
  */
  function rolesOfProfile(profileId, onRecord) {
    var out = { jarl: [], court: [], steward: [], guard: [] };
    var fn = g[onRecord ? '__thornswoodOfficesOnRecord' : '__thornswoodOffices'];
    var got = null;
    try { got = (typeof fn === 'function') ? fn(Number(profileId) || 0) : null; } catch (e) { got = null; }
    for (var i = 0; got && i < OFFICE_KINDS.length; i++) {
      var list = Array.isArray(got[OFFICE_KINDS[i]]) ? got[OFFICE_KINDS[i]] : [];
      for (var j = 0; j < list.length; j++) {
        var h = String(list[j]);
        if (Object.prototype.hasOwnProperty.call(HOLD_TOWN, h) && out[OFFICE_KINDS[i]].indexOf(h) === -1) {
          out[OFFICE_KINDS[i]].push(h);
        }
      }
    }
    return out;
  }

  /* The Discord account a profile is on; a profile the list ties to no account is an account of its own. */
  function officeAccountOf(profileId) {
    var fn = g['__thornswoodAccountOf'];
    var a = '';
    try { a = (typeof fn === 'function') ? String(fn(Number(profileId) || 0) || '') : ''; } catch (e) { a = ''; }
    return a || ('p:' + (Number(profileId) || 0));
  }

  /* Which character of this account holds this office of this hold: { pid, name, at }, or null. */
  function officeHeldBy(office, hold, account) {
    var row = law.held[office + ':' + hold];
    return (row && Object.prototype.hasOwnProperty.call(row, account)) ? row[account] : null;
  }

  /*
    Every office this character holds: the roles of its account, and of
    those only the ones the register says this character holds.
  */
  function officesOfProfile(profileId, onRecord) {
    var pid = Number(profileId) || 0;
    var out = { jarl: [], court: [], steward: [], guard: [] };
    if (!pid) { return out; }
    var roles = rolesOfProfile(pid, onRecord);
    var acct = officeAccountOf(pid);
    for (var i = 0; i < OFFICE_KINDS.length; i++) {
      var k = OFFICE_KINDS[i];
      for (var j = 0; j < roles[k].length; j++) {
        var rec = officeHeldBy(k, roles[k][j], acct);
        if (rec && rec.pid === pid) { out[k].push(roles[k][j]); }
      }
    }
    return out;
  }

  /* The offices this character's account holds that this character does not: the ones it may hold here. */
  function officesToHold(profileId) {
    var pid = Number(profileId) || 0;
    var out = [];
    if (!pid) { return out; }
    var roles = rolesOfProfile(pid);
    var acct = officeAccountOf(pid);
    for (var i = 0; i < OFFICE_KINDS.length; i++) {
      var k = OFFICE_KINDS[i];
      for (var j = 0; j < roles[k].length; j++) {
        var rec = officeHeldBy(k, roles[k][j], acct);
        if (!rec || rec.pid !== pid) { out.push({ office: k, hold: roles[k][j], by: rec }); }
      }
    }
    return out;
  }

  /* Whether this character holds this office of this hold. */
  function holdsOffice(profileId, office, hold) {
    var pid = Number(profileId) || 0;
    if (!pid || !hold) { return false; }
    var o = officesOfProfile(pid);
    return Array.isArray(o[office]) && o[office].indexOf(String(hold)) !== -1;
  }

  /** The Jarl of exactly this hold, by the "Jarl of <Hold>" role. */
  function isJarlOf(profileId, hold) { return holdsOffice(profileId, 'jarl', hold); }

  /** The holds this profile is Jarl of. */
  function jarlHoldsOf(profileId) { return officesOfProfile(profileId).jarl; }

  /** Jarl of any hold. */
  function isJarl(profileId) { return jarlHoldsOf(profileId).length > 0; }

  /** On the Court of exactly this hold. */
  function isCourtOf(profileId, hold) { return holdsOffice(profileId, 'court', hold); }

  /** The Steward of exactly this hold, or its Jarl, who keeps the hold too. */
  function isStewardOf(profileId, hold) {
    return holdsOffice(profileId, 'steward', hold) || isJarlOf(profileId, hold);
  }

  /** The holds this profile keeps as a steward: those it is Steward of, and those it is Jarl of. */
  function stewardHoldsOf(profileId) {
    var o = officesOfProfile(profileId);
    var out = o.steward.slice();
    for (var i = 0; i < o.jarl.length; i++) { if (out.indexOf(o.jarl[i]) === -1) { out.push(o.jarl[i]); } }
    return out;
  }

  /** A steward of any hold, or a Jarl. */
  function isSteward(profileId) { return stewardHoldsOf(profileId).length > 0; }

  /*
    ------------------------------------------------------- guards and cells

    #502. Patrick, 11 October: "jail cells should be usable by guards and
    guards should have jail cell access and the ability to remove posts from
    a notice board for all of these only wiithin their own hold tho", and
    "guards will be players no NPC guards". So a guard is a person in a
    guard's office, of one hold, and every power below is checked against
    that hold.

    A HOLD is the town key the boards and the ledgers use (LEDGER_HOLDS):
    whiterun, solitude, riften, markarth, windhelm, falkreath, morthal,
    dawnstar, winterhold, ravenrock. A jail's hold comes from the world: the
    hold's crime faction names its jail marker, and the jail is the room
    holding the door that leads to it (scripts\dev\Build-JailTable.py, which
    writes JAIL_CELLS below and game\data\jails.json).

    THE REGISTER is law.json beside property.json, in the private folder:
    every cell door a guard has turned, locked or not. Kept apart from
    property.json because none of it is property: a cell is the hold's,
    whoever claims the building it is in.

    WHO IS A GUARD. Patrick, 15 October (#2551): a guard holds that hold's
    "Guard of <Hold>" Discord role, which the hold's Jarl gives and takes,
    from the bot's office panel or the Office tab of the Esc menu (officeCmd). The role
    is the one truth, so the register keeps no guards (it did from #502 to
    #2551); isGuard reads the role through officesOfProfile.

    A CELL IS THE ONE LOCK THAT SHUTS PEOPLE IN. Every other lock here keeps
    people out and never shuts them in (waysIn, latchWaysOut); a cell
    door is a way out of the jail building, so a claim's lock never turns on
    one. A jail is for shutting somebody in, which is what Patrick asked for,
    so only a guard of the hold turns a cell's lock, with the lock key at its
    door, and a cell has no latch. It is the one lock the server keeps for
    everybody (HOW A LOCK WORKS HERE, #9062): locked, it is locked for the
    guard too until they unlock it, and a pick opens it for everybody. A cell
    no guard has turned is as the game ships it, which the server reads from
    the plugins. law.cells keeps which cells a guard locked, for
    lockedJailHere.
  */
  // Written by scripts\dev\Build-JailTable.py from the load order into
  // their table files. JAIL_DOOR: every door inside a hold's jail, to the hold.
  // JAIL_NAME: each hold's jail, by name. (No list of the doors the game
  // ships locked: the server reads those locks from the plugins, #9062.)
  // JAIL_BUILDING: each jail building, to its hold. JAIL_KEY: every key
  // the game made for a cell door, to the hold of its jail. JAIL_ROAD: each
  // building on the road in to a jail, to the holds whose jail it leads to
  // (#5969, guardsPass below).
  var JAIL_DOOR = table('JAIL_DOOR');
  var JAIL_NAME = table('JAIL_NAME');
  var JAIL_BUILDING = table('JAIL_BUILDING');
  var JAIL_KEY = table('JAIL_KEY');
  var JAIL_ROAD = table('JAIL_ROAD');

  /*
    A LOOSE GRATE IS THE CELL'S SECOND WAY OUT (#10363). Two cells have one: a
    grate the game lets a prisoner crawl out through, and it is a door like
    any other. A gate locked beside an open grate held nobody (Patrick, 23
    Dec 2026), so a guard's lock turns both, whichever of the two they are
    at. Each grate, and the gate of the cell it is in, measured from where
    the plugins place them in all ten jails. The other grates there are not in
    a cell: 37b19:Dragonborn.esm is further down the Bulwark's tunnel, and
    ab46a and e8217:Skyrim.esm are the one between Riften's guards and the
    Ratway.
  */
  var CELL_GRATE = {
    'a577d:Skyrim.esm': 'a7618:Skyrim.esm',        // Dragonsreach Dungeon
    '337d2:Dragonborn.esm': '19b09:Dragonborn.esm' // The Bulwark Jail
  };
  /* How hard a guard's cell lock is to open: Apprentice, which a lockpick and both of Ondusi's spells open (#10364). */
  var CELL_LOCK_LEVEL = 25;

  function lawPath() {
    var path = require('path');
    return path.join(path.dirname(registerPath()), 'law.json');
  }

  /*
    The register off disk, rebuilt field by field the way load() rebuilds a
    claim: a cell is a door in JAIL_DOOR with a yes or a no, and a held
    office (#2551) is one of the four offices of one of the ten holds, by
    account, naming a profile above 0. Anything else is dropped and counted,
    never trusted. A register written before #2551 also carries the guards
    and each hold's Jarl seat; nothing reads them, the roles and the held
    offices say who holds an office, and they are not written back.
  */
  function loadLaw() {
    var out = { cells: {}, held: {}, cellBy:{}, cellIn:{} };
    var raw = lawRead.doc;
    if (!raw) { return out; }
    var dropped = 0;
    var cs = (raw && raw.cells && typeof raw.cells === 'object') ? raw.cells : {};
    for (var d in cs) {
      if (!Object.prototype.hasOwnProperty.call(cs, d)) { continue; }
      if (Object.prototype.hasOwnProperty.call(JAIL_DOOR, d)) {
        out.cells[d] = cs[d] === true;
        var by=raw.cellBy&&raw.cellBy[d];if(out.cells[d]&&by&&Number(by.pid)>0)out.cellBy[d]={pid:Number(by.pid),name:String(by.name||'somebody').slice(0,60)};
        var shut=raw.cellIn&&raw.cellIn[d];
        if(out.cells[d]&&shut&&(shut.side===1||shut.side===-1)&&Array.isArray(shut.people))out.cellIn[d]={side:shut.side,
          people:shut.people.filter(function(p){return p&&Number(p.pid)>0;}).map(function(p){return {pid:Number(p.pid),name:String(p.name||'somebody').slice(0,60)};})};
      }
      else { dropped++; }
    }
    // Which character of an account holds each office (#2551). The ten
    // holds are JAIL_NAME's here: HOLD_TOWN is set further down the block.
    var hs = (raw && raw.held && typeof raw.held === 'object') ? raw.held : {};
    var heldRows = 0;
    for (var key in hs) {
      if (!Object.prototype.hasOwnProperty.call(hs, key)) { continue; }
      var bits = String(key).split(':');
      var accounts = hs[key];
      if (bits.length !== 2 || ['jarl', 'court', 'steward', 'guard'].indexOf(bits[0]) === -1 ||
          !Object.prototype.hasOwnProperty.call(JAIL_NAME, bits[1]) || !accounts || typeof accounts !== 'object') {
        dropped++;
        continue;
      }
      for (var acct in accounts) {
        if (!Object.prototype.hasOwnProperty.call(accounts, acct) || acct === '__proto__') { continue; }
        var r = accounts[acct];
        var rpid = r ? Number(r.pid) || 0 : 0;
        if (!(rpid > 0)) { dropped++; continue; }
        if (!out.held[key]) { out.held[key] = {}; }
        out.held[key][acct] = { pid: rpid, name: String(r.name || 'somebody').slice(0, 60), at: Number(r.at) || 0 };
        heldRows++;
      }
    }
    if (dropped) { plog('law: dropped', dropped, 'row(s) that were not a cell door or a held office'); }
    plog('law: read', Object.keys(out.cells).length, 'cell door(s) a guard has turned, and', heldRows,
         'office(s) held by a character');
    return out;
  }

  function saveLaw() {
    try {
      storeWrite(lawPath(), JSON.stringify({ cells: law.cells, held: law.held, cellBy: law.cellBy, cellIn: law.cellIn }, null, 1), lawRead);
      return true;
    } catch (e) {
      plog('law: could not write the register:', e);
      return false;
    }
  }

  var lawRead = storeRead(lawPath(), 'jail cell or held office');
  var law = loadLaw();

  /** A guard of exactly this hold, by the "Guard of <Hold>" role (#2551). */
  function isGuard(profileId, hold) { return holdsOffice(profileId, 'guard', hold); }

  /** The holds this profile guards. */
  function guardHoldsOf(profileId) { return officesOfProfile(profileId).guard; }

  /*
    The ten holds, as the ledgers, the boards, the jails and the office roles
    name them (Build-Discord.py names the role by the town).
  */
  var HOLD_TOWN = {
    whiterun: 'Whiterun', solitude: 'Solitude', riften: 'Riften', markarth: 'Markarth',
    windhelm: 'Windhelm', falkreath: 'Falkreath', morthal: 'Morthal', dawnstar: 'Dawnstar',
    winterhold: 'Winterhold', ravenrock: 'Raven Rock'
  };
  /* What a hold's seat is called. Raven Rock is Dunmer and led by a councilor (The Infamous Storyteller, 23 Dec 2026);
     the same in bot/bot_holds.py and site/lib/members.js, which read the role by this name. */
  function seatTitle(hold) { return hold === 'ravenrock' ? 'Councilor' : 'Jarl'; }

  /* The holds whose Jarl role this profile's account holds with another account (#2551). */
  function jarlClashOf(profileId, onRecord) {
    var fn = g['__thornswoodJarlClash'];
    var got = [];
    try { got = (typeof fn === 'function') ? (fn(Number(profileId) || 0, !!onRecord) || []) : []; } catch (e) { got = []; }
    var out = [];
    for (var i = 0; i < got.length; i++) {
      var h = String(got[i]);
      if (Object.prototype.hasOwnProperty.call(HOLD_TOWN, h) && out.indexOf(h) === -1) { out.push(h); }
    }
    return out;
  }

  /*
    EVERY OFFICE A CHARACTER HOLDS, READ IN ONE PLACE. Since #2551 every
    office is a Discord role on the account, which the door reads from the
    site, held by the one character of the account the register names.
    Anything outside this block that asks who holds what (the drop box, the
    jails, the board) asks this, through g.__thornswoodProperty.officeOf, and
    the readers above are the same rule inside the block, so a rule about
    who holds an office is written once.

      jarlOf     the holds this character is Jarl of: its account holds the
                 role, alone, and this is the character that holds it
      courtOf    the holds whose Court this character sits on
      stewardOf  the holds it keeps as a steward: Steward of, and Jarl of
      guardOf    the holds it guards
      toHold     the offices its account holds that another of its
                 characters, or none yet, holds: { office, hold, by }
      clash      the holds whose Jarl role its account holds with another
                 account, so it does not act as their Jarl (Patrick, 15 Oct)
      jarl, steward   whether jarlOf, stewardOf hold anything
  */
  function officeOf(profileId) {
    var o = officesOfProfile(profileId);
    var stewardOf = stewardHoldsOf(profileId);
    return { jarl: o.jarl.length > 0, jarlOf: o.jarl, courtOf: o.court, stewardOf: stewardOf,
             steward: stewardOf.length > 0, guardOf: o.guard, toHold: officesToHold(profileId),
             clash: jarlClashOf(profileId) };
  }

  /*
    THE ROLES WERE READ AGAIN (#2551). The door calls this each time it has
    written a new list from the site, and the block calls it once as it
    loads. A held office whose account no longer holds the role, in Discord,
    ends here: its record goes, the server log says whose and which, the
    character is told if they are in the world, and the cells and pages
    follow. So a role taken away in Discord, by the bot's panel or by hand,
    takes the office from the character at the next read, and a role given
    back later is held again only when somebody chooses the character. A
    Jarl role two accounts hold is left as it is while they clash: neither
    acts, and the one staff leave it with keeps their character.

    It is not a timer and repairs nothing: it is the register reading the
    one truth it hangs off, when that truth arrives.
  */
  function rolesRead() {
    // Only against a list the door has: with none (no door.json, a file that
    // will not read) nothing is known about the roles, and nothing ends.
    var known = g['__thornswoodRolesKnown'];
    var have = false;
    try { have = typeof known === 'function' && !!known(); } catch (e) { have = false; }
    if (!have) { return 0; }
    var ended = [];
    for (var key in law.held) {
      if (!Object.prototype.hasOwnProperty.call(law.held, key)) { continue; }
      var bits = key.split(':');
      var row = law.held[key];
      for (var acct in row) {
        if (!Object.prototype.hasOwnProperty.call(row, acct)) { continue; }
        var rec = row[acct];
        var roles = rolesOfProfile(rec.pid, true);
        var holds = roles[bits[0]].indexOf(bits[1]) !== -1 && officeAccountOf(rec.pid) === acct;
        var clashed = bits[0] === 'jarl' && jarlClashOf(rec.pid, true).indexOf(bits[1]) !== -1;
        if (holds || clashed) { continue; }
        delete row[acct];
        ended.push({ office: bits[0], hold: bits[1], pid: rec.pid, name: rec.name });
      }
      if (!Object.keys(row).length) { delete law.held[key]; }
    }
    if (!ended.length) { return 0; }
    saveLaw();
    pushAll();
    for (var i = 0; i < ended.length; i++) {
      var e = ended[i];
      plog('law: the', officeRole(e.office, e.hold), 'role is no longer on the account of', e.name,
           '(profile ' + e.pid + ') in Discord, so that character holds the office no more');
      var them = onlineActorOf(e.pid);
      var tell = g.__thornswoodToProfile;
      if (them && typeof tell === 'function') {
        tell(e.pid, 'Your account no longer holds the ' + officeRole(e.office, e.hold) +
                     ' role in Discord, so this character is no longer ' + officeRole(e.office, e.hold) + '.');
        redrawPanel(them);
      }
    }
    return ended.length;
  }
  g.__thornswoodRolesRead = function () { rolesRead(); };

  /** The hold whose jail this door is in, or null. */
  function jailHoldOf(doorDesc) {
    var d = String(doorDesc || '');
    return Object.prototype.hasOwnProperty.call(JAIL_DOOR, d) ? JAIL_DOOR[d] : null;
  }

  /*
    THE REST OF THE JAIL RULES (#502): no timer,
    release by that hold's guards, lockpicking allowed, the game's jail keys
    open nothing, /stuck does not move someone out of a locked cell, and
    dying in a cell wakes at a temple.

    A building containing cells is an ordinary claimable place (#7071).
    Holding it grants no guard authority: its actual cell locks remain the
    hold's guards' responsibility and are never overridden by a claim.

    AND NO CLAIM SHUTS THE GUARDS OUT (#5969). A claim's lock shuts every way
    into a building, and Falkreath Jail is reached only through Falkreath
    Barracks, so a lock on the barracks shut Falkreath's guards out of their
    own cells (measured on the stand-in server with the whole gamemode).
    Dawnstar's and Morthal's jails are the same, and Windhelm Barracks is
    reached only through the Palace of the Kings or the Palace Underworks.
    So the hold's guards unlock the jail building and the road in to it
    (JAIL_ROAD, the buildings on the shortest ways from open ground to the
    jail, out of Build-JailTable.py) whatever lock a claim put on them, the
    way the holder and a key do (mayPass): the lock key at its door unlocks
    it, for everybody (#9062). A guard does not lock it again (mayLock): that
    stays the holder's, the key's and the deed's. Nobody else does, and the
    claim, its deed and its keys are untouched.

    THE GAME'S JAIL KEYS. Each cell door's lock names a key the game made
    (JAIL_KEY), and a key in somebody's pack opens that lock for everybody,
    guard or no guard: the server opens a lock for whoever carries its key
    (#9062). So the keys are not handed out: measured on 12 October, the
    load order has them on the cut guards and jailors, on two quests that do
    not run, in two containers in the editor's test cell, and lying on the
    floor in four places, three of them inside the Morthal, Dawnstar and
    Riften jails. The spoils block leaves a jail key where it lies and takes
    it out of a container, the way it does a sword.

    /STUCK. The server knows the room somebody is in and not which side of a
    cell door they stand, so the rule is kept at the room: in a jail where a
    guard has a cell locked, /stuck does not move anybody but that hold's
    guards (lockedJailHere, asked by the stuck block). Everybody else there
    walks out, or a guard lets them out, or /helpme reaches staff.

    No timer, release by the hold's guards, lockpicking and the temple on
    death are what the cells and the respawn already do; game/tests/test-502-jail-rules.js
    holds each of them.
  */

  /** The hold whose jail this building is, or null. */
  function jailOfBuilding(building) {
    var b = String(building || '');
    return Object.prototype.hasOwnProperty.call(JAIL_BUILDING, b) ? JAIL_BUILDING[b] : null;
  }

  /** The holds whose guards go through this building to their jail: the jail's own, and the road's (#5969). */
  function jailRoadHolds(building) {
    var b = String(building || '');
    var out = [];
    var own = jailOfBuilding(b);
    if (own) { out.push(own); }
    var road = Object.prototype.hasOwnProperty.call(JAIL_ROAD, b) && Array.isArray(JAIL_ROAD[b]) ? JAIL_ROAD[b] : [];
    for (var i = 0; i < road.length; i++) { if (out.indexOf(String(road[i])) === -1) { out.push(String(road[i])); } }
    return out;
  }

  /** Whether this person is a guard of a hold whose jail this building is, or is on the road in to (#5969). */
  function guardsPass(profileId, building) {
    if (!profileId) { return false; }
    var holds = jailRoadHolds(building);
    for (var i = 0; i < holds.length; i++) { if (isGuard(profileId, holds[i])) { return true; } }
    return false;
  }

  /** The hold whose cell door a key the game made opens, or null, by the key's descriptor. */
  function jailKeyHold(keyDesc) {
    var k = String(keyDesc || '');
    return Object.prototype.hasOwnProperty.call(JAIL_KEY, k) ? JAIL_KEY[k] : null;
  }

  /**
   * The jail this person stands in, by name, while a guard has one of its
   * cells locked and they are not a guard of that hold; otherwise null.
   */
  function lockedJailHere(actorId, profileId) {
    var cell = '';
    try { cell = String(mp.get(actorId, 'worldOrCellDesc') || ''); } catch (e) { cell = ''; }
    var hold = jailOfBuilding(cell);
    if (!hold || isGuard(profileId, hold)) { return null; }
    // A cell a guard locked, which nobody has picked open since (#9062).
    for (var d in law.cells) {
      if (Object.prototype.hasOwnProperty.call(law.cells, d) && law.cells[d] === true && JAIL_DOOR[d] === hold &&
          cellShut(d)) {
        return JAIL_NAME[hold];
      }
    }
    return null;
  }

  /** Whether a cell door is locked, for everybody: the server's lock (#9062). */
  function cellLocked(doorDesc) {
    return lockedNow(String(doorDesc || ''));
  }

  /** The gate of the cell this door is in: a grate's own gate, or the door itself. */
  function gateOf(doorDesc) {
    var d = String(doorDesc || '');
    return Object.prototype.hasOwnProperty.call(CELL_GRATE, d) ? CELL_GRATE[d] : d;
  }
  /** Every door out of the cell this door is in: its gate first, then its grate. */
  function cellDoors(doorDesc) {
    var gate = gateOf(doorDesc);
    return [gate].concat(Object.keys(CELL_GRATE).filter(function (d) { return CELL_GRATE[d] === gate; }));
  }
  /** Whether the whole cell is locked. One door of it picked open, and it is not. */
  function cellShut(doorDesc) {
    return cellDoors(doorDesc).every(cellLocked);
  }

  /** The cell door a key press names, by the form id the crosshair gives, or null. */
  function cellOfId(raw) {
    raw = String(raw || '');
    if (!/^[0-9a-f]{1,8}$/i.test(raw)) { return null; }
    var desc = '';
    try { desc = String(mp.getDescFromId(parseInt(raw, 16)) || ''); } catch (e) { desc = ''; }
    return (desc && jailHoldOf(desc)) ? desc : null;
  }

  /*
    A guard locks or unlocks a cell (#502). The lock key at a cell door,
    while the cell door is the door they just opened or are looking at, the
    way a house is locked at its door: /lock or /unlock with the door's id,
    which nobody is told to type. Only a guard of the jail's hold. It turns
    the server's lock, for everybody (#9062), on every door out of that cell
    (CELL_GRATE). The register keeps the cell by its gate.
  */
  function lockCell(actorId, profileId, toProfile, on, doorDesc, fromOffice) {
    var hold = jailHoldOf(doorDesc);
    var v = null;
    try { v = mp.get(actorId, DOOR_PROPERTY); } catch (e) { v = null; }
    if(fromOffice){
      var distance=distanceTo(actorId,idOf(doorDesc));
      if(distance<0||distance>1050){toProfile(profileId,'Too far. Stand within 15 m of that cell.');return true;}
    }else if (!hold || !v || typeof v !== 'object' || String(v.door || '') !== doorDesc ||
        (Date.now() - (Number(v.at) || 0)) > DOOR_MEMORY_MS) {
      toProfile(profileId, 'Open the cell door you mean first.');
      return true;
    }
    if (!isGuard(profileId, hold)) {
      var mine = guardHoldsOf(profileId).length > 0;
      toProfile(profileId, mine
        ? 'That cell is in ' + JAIL_NAME[hold] + '. A guard keeps the cells of their own hold.'
        : 'A cell is a guard\'s to lock.');
      return true;
    }
    var ways = cellDoors(doorDesc), gate = ways[0];
    if (ways.every(function (d) { return cellLocked(d) === !!on; })) {
      toProfile(profileId, 'The cell is already ' + (on ? 'locked' : 'unlocked') + '.');
      return true;
    }
    if (!ways.map(function (d) { return (!on || setLockLevel(d, CELL_LOCK_LEVEL)) && turnLock(d, on); }).every(Boolean)) {
      toProfile(profileId, 'The cell\'s lock did not turn. Ask staff to check it.');
      return true;
    }
    law.cells[gate] = !!on;
    if (on) {
      law.cellBy[gate] = { pid: Number(profileId), name: personName(actorId) };
      var shut = shutIn(gate, actorId);
      if (shut) { law.cellIn[gate] = shut; } else { delete law.cellIn[gate]; }
    } else { delete law.cellBy[gate]; delete law.cellIn[gate]; }
    // The lock itself is the engine's and is saved there; this is only the
    // record of which cells a guard locked, and who did. Said as it is, not
    // turned back: saveLaw logs why it could not write.
    if (saveLaw() === false) {
      toProfile(profileId, 'The cell is ' + (on ? 'locked' : 'unlocked') + ', but the jail record could not be written. Ask staff to check the server log.');
    }
    var who = personName(actorId);
    plog('law: a guard of', hold, '(' + who + ', profile ' + profileId + ')', on ? 'locked' : 'unlocked',
         'cell door', ways.join(' and '), 'in', JAIL_NAME[hold]);
    // Nothing in the chat (SAID IN THE CHAT, OR SEEN AT THE DOOR, at setLock).
    var online = [];
    try { online = mp.get(0, 'onlinePlayers') || []; } catch (e2) { online = []; }
    // The ledger every guard of the hold and its Jarl may have open.
    for (var g2 = 0; g2 < online.length; g2++) {
      var keeper = profileOf(online[g2]);
      if (online[g2] !== actorId && (isGuard(keeper, hold) || isJarlOf(keeper, hold))) { redrawPanel(online[g2]); }
    }
    return true;
  }

  /*
    WHO IS IN WHICH CELL, for the jail ledger. The server knows where a cell's
    door stands and which way it faces, not the room behind it: a door stands
    along its own X, so its own Y is through it. Whoever locks the cell is
    outside it, which says which side is in. In is that side of this door,
    within CELL_DEEP of it and nearer to it than to any other cell door.
    side is 1 or -1 along the door's Y; 0 when it could not be read.
  */
  var CELL_DEEP = 560, CELL_WIDE = 280, CELL_TALL = 200;   // units, 70 to a metre: the longest cells are about 8 m
  function throughDoor(doorId, actorId) {
    var a = null, b = null, turn = null;
    try {
      if (String(mp.get(doorId, 'worldOrCellDesc') || '') !== String(mp.get(actorId, 'worldOrCellDesc') || '')) { return null; }
      a = mp.get(actorId, 'pos'); b = mp.get(doorId, 'pos'); turn = mp.get(doorId, 'angle');
    } catch (e) { return null; }
    if (!a || !b || !turn) { return null; }
    var z = Number(turn[2]) * Math.PI / 180, dx = a[0] - b[0], dy = a[1] - b[1];
    return { deep: dx * Math.sin(z) + dy * Math.cos(z), wide: dx * Math.cos(z) - dy * Math.sin(z), tall: a[2] - b[2] };
  }
  function nearestCell(actorId, hold) {
    var best = '', bestD = Infinity;
    for (var d in JAIL_DOOR) {
      if (!Object.prototype.hasOwnProperty.call(JAIL_DOOR, d) || JAIL_DOOR[d] !== hold || gateOf(d) !== d) { continue; }
      var far = distanceTo(actorId, idOf(d));
      if (far >= 0 && far < bestD) { bestD = far; best = d; }
    }
    return best;
  }
  function peopleBehind(doorDesc, side) {
    var id = idOf(doorDesc), hold = jailHoldOf(doorDesc), out = [], all = [];
    try { all = mp.get(0, 'onlinePlayers') || []; } catch (e) { all = []; }
    for (var i = 0; i < all.length; i++) {
      var at = throughDoor(id, all[i]);
      if (!at || at.deep * side <= 0 || Math.abs(at.deep) > CELL_DEEP || Math.abs(at.wide) > CELL_WIDE ||
          Math.abs(at.tall) > CELL_TALL || nearestCell(all[i], hold) !== doorDesc) { continue; }
      out.push({ pid: profileOf(all[i]), name: personName(all[i]) });
    }
    return out;
  }
  /* Who the cell is shut on, as it is locked, or null when the door's place could not be read. */
  function shutIn(doorDesc, guardActor) {
    // A grate is inside its cell, wherever the guard stands.
    var grate = cellDoors(doorDesc)[1];
    var at = throughDoor(idOf(doorDesc), grate ? idOf(grate) : guardActor);
    if (!at || !at.deep) { return null; }
    var side = (at.deep > 0) === !!grate ? 1 : -1;
    return { side: side, people: peopleBehind(doorDesc, side) };
  }
  /* Who is in a locked cell now: whoever is behind its door, and whoever left the world from in there. */
  function inCell(doorDesc) {
    var shut = law.cellIn[doorDesc];
    if (!shut) { return []; }
    var now = peopleBehind(doorDesc, shut.side);
    return now.concat(shut.people.filter(function (p) { return !onlineActorOf(p.pid); })).map(function (p) { return p.name; });
  }

  /*
    Who holds this building, or null.

    THE LAPSE IS ANSWERED HERE rather than by a timer, which is the same choice
    the farming block made: there is no tick that would notice sooner, and
    nothing in the world changes when a claim lapses except the answer to this
    question. Reading it is what drops it.

    Two weeks is counted from the last time the holder opened one of its doors,
    not from the day they claimed it. Patrick: "if they don't enter the house for
    so long it gets taken". Somebody who lives somewhere keeps it.
  */
  /*
    A FACTION'S BASE (#8110). Patrick's design, 6 Dec 2026: some tier 5
    dungeons, the Legends, are only for certain factions, and the faction
    that clears one takes the place as its base (legends.ts). It is held the
    way a claim is held: one claim on each of its rooms, in this register,
    that lapses after lapseDays with nobody of the faction going in, and that
    a steward and the court deal with like any other. What makes it the
    faction's:
      - faction on the claim names it, by the name of its member role in
        Discord, and the claim's name is the faction's ("the Dawnguard");
      - its holder (by) is the character of the account that holds the
        faction's Leader role, as the faction's book is (staff-spells.ts);
        when another account's character takes up the Leader role and opens
        the door, the holding moves to it, as the book does;
      - everybody whose account is in the faction turns its lock with the
        lock key, both ways, as its holder does (mayPass and mayLock), and
        each of them going in keeps it, as the holder going in keeps a house
        (factionMember: the door's __thornswoodFactionsOf);
      - it is nobody's one property of their own (ownClaimOf);
      - no person claims a room of a faction's Legend for themselves. Until it
        is cleared nobody does; once cleared and held by nobody (the clear was
        a tie, or the faction's holding lapsed) a Leader of one of its
        factions claims it at the door, for the faction.
    No deed is handed for a faction's base: it moves with the Leader role,
    not with a book in a pack. Its holder is handed the master key at the
    door, as any holder without one is (A HOLDING FROM BEFORE MASTER KEYS).
  */
  /*
    A FACTION A PARTY FOUNDED (#10471, founding.ts) holds a place under its
    key, "book:" and its id, and the books say who is in it and whose it is.
    Its owner is the one it is held by, so a claim follows the faction when it
    is handed on, and ends the moment the faction does (ofFounded). Nobody
    outside it is shown that a group exists (Patrick, 21 December 2026), so
    they read "a bandit gang" where its people read its name.
  */
  function founded(faction) {
    return /^book:/.test(String(faction || '')) && g.__thornswoodBooks ? g.__thornswoodBooks.founded(faction) : undefined;
  }
  /* A claim held for one, set right by the books. Answers false when the faction is over. */
  function ofFounded(building, c) {
    var f = founded(c.faction);
    if (f === undefined) { return true; }
    if (!f) { return false; }
    if (c.by !== f.owner) {
      plog(nameOf(building), 'is held for', f.name, 'by profile', f.owner, 'now, who owns it (it was profile ' + c.by + ')');
      c.by = f.owner;
      delete c.master;
      save();
    }
    return true;
  }
  function factionMember(profileId, faction) {
    var own = founded(faction);
    if (own) { return own.people.indexOf(Number(profileId)) >= 0; }
    var f = g.__thornswoodFactionsOf;
    if (!profileId || !faction || typeof f !== 'function') { return false; }
    var mine = f(profileId);
    return Array.isArray(mine) && mine.indexOf(faction) >= 0;
  }
  function leadsFaction(profileId, faction) {
    var own = founded(faction);
    if (own) { return own.owner === Number(profileId); }
    var f = g.__thornswoodBookRoles;
    var row = (profileId && typeof f === 'function') ? f(profileId) : null;
    return !!(row && Array.isArray(row.leads) && row.leads.indexOf(faction + ' Leader') >= 0);
  }
  /* What a faction is called, to this person: 'staff' reads every name. */
  function factionName(faction, viewer) {
    if (/^book:/.test(faction)) {
      var own = founded(faction);
      return !own ? 'a faction' : viewer === 'staff' || own.people.indexOf(Number(viewer)) >= 0 ? own.name : own.of;
    }
    return /^the /i.test(faction) ? faction : 'the ' + faction;
  }
  function factionHolder(c, viewer) { return c.faction ? factionName(c.faction, viewer) : c.name; }
  /* The faction's Legend this building is a room of, or ''. */
  function factionLegendOf(building) {
    var L = g.__thornswoodLegends;
    return (L && typeof L.factionPlace === 'function') ? L.factionPlace(building) : '';
  }
  var buildingByLower = null;
  function buildingKey(room) {
    if (!buildingByLower) {
      buildingByLower = {};
      for (var k in BUILDING_NAME) {
        if (Object.prototype.hasOwnProperty.call(BUILDING_NAME, k)) { buildingByLower[k.toLowerCase()] = k; }
      }
    }
    var low = String(room || '').toLowerCase();
    if (Object.prototype.hasOwnProperty.call(buildingByLower, low)) { return buildingByLower[low]; }
    // A room of a base in a tier copy, which no door leads into, so no
    // building's name is read out of it: the Legend's own table names it (#9587).
    var place = factionLegendOf(low);
    if (!place) { return ''; }
    var rooms = g.__thornswoodLegends.roomsOf(place);
    for (var i = 0; i < rooms.length; i++) {
      if (String(rooms[i]).toLowerCase() === low) { return String(rooms[i]); }
    }
    return '';
  }

  /*
    A FACTION'S BASE IN A TIER COPY (#9587). Patrick, 23 Dec 2026, "Both" on
    the page: a dungeon the designer gives tiers that is also a faction's
    Legend keeps the designer's tiers, open to everybody, and the Legend is
    its tier 5 copy (Dustman's Cairn). Whichever faction clears it takes that
    copy as its base. Everybody goes in at the place's one door and picks a
    tier there, so the door is the public dungeon's and stays unlocked for
    the lower tiers, and the copy has no door of its own.
      - The lock key at the place's door acts on the base behind it
        (keyBuilding): a Leader claims it there once nobody holds it, and its
        people lock and unlock it there.
      - Its lock is the register's, on each of its rooms' claims, since there
        is no door for the server to keep it on (buildingLocked,
        lockBuilding). The door panel asks it before tier 5 lets anybody in
        (dungeon-entry.ts): while it is locked, only who may pass a locked
        base's door goes in (mayPass). There is no door lock to pick.
  */
  function isCopyBase(building) {
    return !!building && !!factionLegendOf(building) && !doorsOf(building).length;
  }
  /* The building the lock key acts on at a door of this one: the base behind a public dungeon's door (#9587), or itself. */
  function keyBuilding(building) {
    if (!building || !isPublicDungeon(building)) { return building; }
    var L = g.__thornswoodLegends;
    var place = (L && typeof L.baseBehind === 'function') ? L.baseBehind(building) : '';
    var rooms = place ? L.roomsOf(place) : [];
    var b = rooms.length ? buildingKey(rooms[0]) : '';
    return b || building;
  }
  /* The rooms of the base this room is part of, as the register keys them. */
  function copyBaseRooms(building) {
    var L = g.__thornswoodLegends;
    var rooms = L.roomsOf(factionLegendOf(building)), out = [];
    for (var i = 0; i < rooms.length; i++) {
      var b = buildingKey(rooms[i]);
      if (b && out.indexOf(b) < 0) { out.push(b); }
    }
    return out;
  }
  /*
    Every room of the place that is a building becomes the faction's, held
    by this character (legends.ts at the clear; claim() for a Leader at the
    door). Answers how many, or 0 when the register could not be written,
    and then nothing changed.
  */
  function grantFaction(rooms, faction, pid) {
    if (!Array.isArray(rooms) || !faction || !(Number(pid) > 0)) { return 0; }
    var now = Date.now();
    var was = {}, done = [];
    for (var i = 0; i < rooms.length; i++) {
      var b = buildingKey(rooms[i]);
      if (!b || done.indexOf(b) >= 0) { continue; }
      if (Object.prototype.hasOwnProperty.call(claims, b)) { was[b] = claims[b]; }
      claims[b] = { by: Number(pid), name: factionName(faction), faction: faction, at: now, touched: now,
                    upkeep: { until: now + UPKEEP_WEEK_MS } };
      done.push(b);
    }
    if (!done.length) { return 0; }
    if (!save()) {
      for (var j = 0; j < done.length; j++) {
        if (was[done[j]]) { claims[done[j]] = was[done[j]]; } else { delete claims[done[j]]; }
      }
      plog('could not save', factionName(faction) + '\'s base:', done.map(nameOf).join(', '));
      return 0;
    }
    for (var k2 in was) {
      if (Object.prototype.hasOwnProperty.call(was, k2) && was[k2].faction !== faction) {
        plog(nameOf(k2), 'was held by', was[k2].name, '(profile ' + was[k2].by + ') and is now', factionName(faction) + '\'s base');
      }
    }
    pushAll();
    plog(done.map(nameOf).join(', '), 'held for', factionName(faction), 'by profile', pid);
    return done.length;
  }

  function holderOf(building) {
    building = cleared().wholeOf(building);
    if (!Object.prototype.hasOwnProperty.call(claims, building) || nobodysPlace(building)) { return null; }
    var c = claims[building];
    if (!ofFounded(building, c)) {
      keepOwed(building, c, Date.now());
      delete claims[building];
      save();
      claimEnded(building);
      pushAll();
      plog('the claim on', nameOf(building), 'ended with the faction it was held for');
      return null;
    }
    var days = lapseDays();
    if (days > 0 && Date.now() >= lapsesAt(c)) {
      // What the holder owed, counted up to the lapse and no further, stays theirs (#3950).
      keepOwed(building, c, lapsesAt(c));
      delete claims[building];
      save();
      // Its lock goes with it (claimEnded), and nobody's list holds it now.
      claimEnded(building);
      pushAll();
      plog('the claim on', nameOf(building), 'held by', c.name, 'lapsed after', days,
           'days with nobody going in');
      return null;
    }
    return c;
  }

  /* When a claim lapses if nobody goes in: the lapse days from the last visit, or later when staff added days. 0 when claims do not lapse. */
  function lapsesAt(c) {
    var days = lapseDays();
    return days > 0 ? Math.max((Number(c.touched) || 0) + days * 86400000, Number(c.stays) || 0) : 0;
  }

  /** What a building is called, for a sentence: the name staff gave it, or the one it shipped with. */
  function nameOf(building) {
    return Object.prototype.hasOwnProperty.call(givenNames, building) ? givenNames[building] : gateCalled(building) || shippedName(building);
  }

  /*
    What a hold's gate is called (#9586), or '' for any other place. The
    plugins call every one "A gate", and Whiterun has 22 for its Steward to
    pick between, so each is called after the nearest building, with a number
    where one building has several. Its key and its deed carry its site
    number. Neither a door nor a building moves, so they are read once.
  */
  var gateNames = null;
  function gateCalled(building) {
    if (!isHoldsGate(building)) { return ''; }
    if (!gateNames) {
      var called = Object.create(null), many = Object.create(null);
      Object.keys(HOLD_PLACE).filter(isHoldsGate).sort().forEach(function (gate) {
        var is = placeIs(gate).split(':'), id = idOf(gate), near = '';
        try { near = id ? nearestDoors(doorsStand().street, String(mp.get(id, 'worldOrCellDesc') || ''), mp.get(id, 'pos'), YARD_REACH)[0] || '' : ''; } catch (e) { near = ''; }
        var name = (is[0] === 'entrance' ? HOLD_TOWN[is[1]] + ' entrance' : 'Gate') + (near ? ' by ' + shippedName(near) : ''), key = is[1] + name;
        many[key] = (many[key] || 0) + 1;
        called[gate] = name + (many[key] > 1 ? ' (' + many[key] + ')' : '');
      });
      gateNames = called;
    }
    return gateNames[building] || '';
  }
  function isHoldsGate(site) { return /^(entrance|hold):/.test(placeIs(site)) && shippedName(site) === 'A gate'; }

  /** The name it shipped with, which its keys, mold and deed carry: they are matched by it, so a rename leaves them working. */
  function shippedName(building) {
    if (building === 'testroom-house') { return 'Test house'; }
    var ruled = cleared().placeOf(building);
    if (ruled && ruled.key === building) { return ruled.name; }
    if (Object.prototype.hasOwnProperty.call(BUILDING_NAME, building)) { return BUILDING_NAME[building]; }
    // A room of a base in a tier copy is called by its Legend (#9587).
    var legend = factionLegendOf(building);
    return legend || building;
  }

  /*
    WHOSE A GATE IS, AND WHAT IS THE HOLD'S OWN (#9586). Patrick, 27 December 2026: "only the hold's
    steward should be able to claim Hold walls, entrances", and "yeah so that
    means like gates and stuff too". The door table names a gate after its own
    door, so each was a claim anybody could make: a farm's fence and a city's
    docks gate alike. scripts\dev\Build-HoldPlaces.py measures each out of
    the plugins, and game\data\hold-places.json says why:

      'entrance:<hold>'  a way between a walled city and the land outside it;
      'hold:<hold>'      a town's gate, or one in its walls and streets;
      a building         the building whose yard it closes, which it goes with;
      'nobody'           a lift, a shrine or a gate in the wild.

    The same table names the hold's own buildings no palace or jail table
    does, from records\hold-places.json: 'temple:', 'hall:' (of the Dead),
    'walls:', 'guard:' (guard and army buildings), 'works:' (its working
    buildings) and 'guild:'<hold> (the home of a guild or an order). Patrick,
    of the first two: "those will be like the palace and gates and stuff tho
    so only stewards can claim and than give them", and of the last three the
    same (A on q-10371-claims-1 to 3). A tomb, a sewer or holy ground is
    'nobody' (A on q-10371-claims-4-tombs).
  */
  var HOLD_PLACE = table('HOLD_PLACE');
  var HOLDS_OWN = /^(entrance|hold|temple|hall|walls|guard|works|guild):/;
  var OWN_KIND = { entrance: 'a city entrance', hold: 'the hold\'s gates', temple: 'a temple', hall: 'a Hall of the Dead', walls: 'the hold\'s walls',
                   guard: 'a guard building', works: 'a building of the hold\'s own', guild: 'the home of a guild or an order' };
  function placeIs(site) {
    return Object.prototype.hasOwnProperty.call(HOLD_PLACE, site) ? HOLD_PLACE[site] : '';
  }

  /** The building a door belongs to, or null when it is not a door we know. */
  function buildingOf(doorDesc) {
    if (Object.prototype.hasOwnProperty.call(BUILDING_BY_DOOR, doorDesc)) { return siteOf(BUILDING_BY_DOOR[doorDesc]); }
    // A runtime reference has its own server ID and no plugin suffix.
    if (typeof doorDesc === 'string' && /^[0-9a-f]{1,6}$/i.test(doorDesc) && roomDoorDesc() === doorDesc) { return ROOM_HOUSE; }
    return null;
  }
  /* The one building a site is claimed as: a building's own gate is the building's, and a room of a ruled dungeon is the dungeon's. */
  function siteOf(site) {
    var is = placeIs(site);
    return cleared().wholeOf(!is || is === 'nobody' || HOLDS_OWN.test(is) ? site : is);
  }

  /*
    A DUNGEON OR CAMP WITH A CLAIM RULE (#9586, dungeon-claims.ts, where the
    rules are). It is one claim whatever number of rooms it has, so a door of
    any of its rooms is a door of the place (wholeOf), and a claim on it goes
    through its rule. The block loads before this one.
  */
  function cleared() { return g.__thornswoodDungeonClaims; }

  function isPublicDungeon(building) {
    // Pinewatch's claim is the cabin. Its encounter uses the same tier table.
    if (building === '1522f:Skyrim.esm') { return false; }
    // A faction's Legend is the faction's base once it is cleared (#8110,
    // A FACTION'S BASE below), so it is not an ordinary dungeon open to all.
    var legends = g.__thornswoodLegends;
    if (legends && typeof legends.factionPlace === 'function' && legends.factionPlace(building)) { return false; }
    if (isDungeonPlace(building)) { return true; }
    var loot = g.__thornswoodDungeonLoot;
    return !!(loot && typeof loot.tierOf === 'function' && loot.tierOf(building));
  }

  /*
    WHICH PLACES ARE DUNGEONS, TIER OR NO TIER. Patrick, 23 December 2026:
    "the dungeons that are perment dungeons and not claimable afterwards
    people should not be able to claim the property or any sotrage inside".
    The tier table names the rooms a dungeon is offered at, so 150 rooms of
    dungeons with no tier of their own, and the gates in Blackreach and the
    Tribune, could be claimed like a house (measured 24 December).
    scripts\dev\Build-DungeonPlaces.py reads the answer out of the plugins:
    each room, gate and world whose location the game marks as a dungeon, and
    each square of ground outdoors one stands on ("3c:Skyrim.esm 12,-5"). A
    working mine, and a room people live in, is not one.
  */
  var DUNGEON_PLACE = table('DUNGEON_PLACE');
  function isDungeonPlace(place) {
    return Object.prototype.hasOwnProperty.call(DUNGEON_PLACE, String(place || ''));
  }
  function isDungeonGround(world, pos) {
    return !!pos && isDungeonPlace(world + ' ' + Math.floor(Number(pos[0]) / 4096) + ',' + Math.floor(Number(pos[1]) / 4096));
  }

  var PUBLIC_DUNGEON_CLAIM = 'This dungeon is open to visitors and cannot be claimed.';
  var WILD_GATE_CLAIM = 'This belongs to no building and no hold, so nobody can claim it.';
  var TOMB_CLAIM = 'Nobody can claim a tomb, a sewer or holy ground.';
  var CREATION_ROOM_CLAIM = 'This is where new characters are made, so nobody can claim it.';

  /*
    WHAT NOBODY MAY HOLD. Patrick, 23 Dec 2026: "Nobody should be able to
    claim the creation hall." The door table lists every door the plugins
    place, so the claim is where a place is refused, and this is the one
    question every claim, grant, prompt and register read asks:

      - the room new characters are made in. The creation block answers for
        it out of chargen.json, the record that puts people there, so the
        rule goes with the room when it moves. The rule used to be a cell
        named in last-plugin-policy.json, and it stayed on the old hall when
        creation moved to the cellar (#9614);
      - a gate in the wild, which is no building's and no hold's, and a tomb,
        a sewer or holy ground (HOLD_PLACE);
      - a public dungeon, and a gate standing inside one. A room of a dungeon
        is known by its own id, and so is a gate of the game's own
        (isDungeonPlace). A gate in a tier copy of a dungeon that is a world
        of its own (Labyrinthian's) is a site named after the door, so it is
        asked about the world it stands in. The dungeons the designer lets
        people claim are asked about their rule (dungeon-claims.ts).

    Answers what a person who tries is told, or '' for a place like any other.
  */
  function nobodysPlace(building) {
    if (isCreationRoom(building)) { return CREATION_ROOM_CLAIM; }
    // One with a rule is its holder's while it is held, and otherwise waits for what the rule asks (#9586).
    var ruled = cleared().placeOf(building);
    if (ruled) { return Object.prototype.hasOwnProperty.call(claims, ruled.key) ? '' : cleared().whyNot(ruled); }
    if (placeIs(building) === 'nobody') { return isGate(building) ? WILD_GATE_CLAIM : TOMB_CLAIM; }
    return isPublicDungeon(building) || isDungeonGate(building) ? PUBLIC_DUNGEON_CLAIM : '';
  }

  function isCreationRoom(cell) {
    var chargen = g.__thornswoodChargen;
    return !!(cell && chargen && typeof chargen.isHall === 'function' && chargen.isHall(cell));
  }

  // Where a gate stands never changes, so each is read once.
  var gateInDungeon = {};
  function isDungeonGate(building) {
    // Only a site named after one of its own doors is a gate; the rest are rooms.
    if (!building || buildingOf(building) !== building) { return false; }
    if (Object.prototype.hasOwnProperty.call(gateInDungeon, building)) { return gateInDungeon[building]; }
    var loot = g.__thornswoodDungeonLoot;
    if (!loot || typeof loot.tierOf !== 'function') { return false; }
    var world = '';
    try { world = String(mp.get(idOf(building), 'worldOrCellDesc') || ''); } catch (e) { world = ''; }
    if (!world) { return false; }
    gateInDungeon[building] = isPublicDungeonSpace(world);
    return gateInDungeon[building];
  }

  /*
    A WORLD EVENT LOCKS ITS BUILDINGS (#9721). Patrick, 21 Dec 2026: while an
    event is on "buildings and stuff be unclaimable", and switched off they can
    be claimed again. The world events block answers which event, if any,
    holds a building now; nobody claims it and no steward grants it until
    staff switch that event off.
  */
  function eventLock(building) {
    var events = g.__thornswoodWorldEvents;
    try { return events && events.claimRefusal ? events.claimRefusal(building) : null; }
    catch (e) { plog('world events lock check failed:', e); return 'The world events could not be read, so nothing is claimed now. Ask staff to check them.'; }
  }

  /*
    And the ground of a city an event holds, for a chest or a farm on it
    (#10494, Patrick, 27 Dec 2026: "All are now unclaimbale"): the line that
    refuses it, or ''.
  */
  function heldPlace(cell, pos) {
    var events = g.__thornswoodWorldEvents;
    return events && events.placeRefusal ? events.placeRefusal(cell, pos) || '' : '';
  }

  /*
    WHOSE HOLD A BUILDING IS IN (#2551). Patrick, 16 October, answer C: a
    Steward evicts and sets rent only in their own hold, by a table giving
    every claimable building the hold its door opens onto.
    scripts\dev\Build-BuildingHolds.py measures it out of the plugins: the
    places the building's doors open onto, and the hold whose location record
    those places' locations reach. A building none of that gives a hold is
    left out, and holdOfBuilding answers null for it: no Steward settles it.
  */
  // Written by scripts\dev\Build-BuildingHolds.py from the load order into
  // its table file. Each claimable building, to the hold its doors open onto, in the
  // town keys the offices use. A building the plugins give no hold is not here;
  // game\data\building-holds.json says how each was measured and why each
  // building left out was.
  var BUILDING_HOLD = table('BUILDING_HOLD');

  /** The hold a building is in, in the offices' town keys, or null. */
  function holdOfBuilding(building) {
    if (cleared().isCamp(building)) { return cleared().placeOf(building).rule.hold; }
    // A hold's gate says whose it is, also where the plugins give its ground no hold (Rorikstead's).
    if (HOLDS_OWN.test(placeIs(building))) { return placeIs(building).split(':')[1]; }
    return Object.prototype.hasOwnProperty.call(BUILDING_HOLD, building) ? BUILDING_HOLD[building] : null;
  }

  // The crossings between Tamriel and the five walled city worlds. Both leaves
  // of one are one property. Routes through an interior, such as a house or
  // the sewers, keep their own property rules.
  function isCityEntrance(building) { return placeIs(building).indexOf('entrance:') === 0; }

  /*
    A HOLD'S PALACE IS THE STEWARD'S TO CLAIM (#5969). Patrick, 7 December
    2026: "make the palace exteriors and interiors claimable by a steward
    only in the same manner as the City entrances and exits". So a palace
    building is claimed as a city entrance is: only by the Steward of its
    hold, through the office, never as the one property a character claims
    of their own, and never granted unclaimed. Its deed is an ordinary deed
    once claimed. scripts\dev\Build-PalaceTable.py measures which buildings
    are a palace out of the plugins: each location the game marks
    LocTypeStewardsDwelling (CWCapitalHQ in a hold with none), every room in
    it, and every room entered only from inside it. game\data\palaces.json
    says how each was found.
  */
  // Written by scripts\dev\Build-PalaceTable.py: each palace building to its
  // hold, in the town keys the offices use.
  var PALACE_BUILDING = table('PALACE_BUILDING');

  function isPalace(building) {
    return Object.prototype.hasOwnProperty.call(PALACE_BUILDING, building);
  }

  /*
    A building only its hold's Steward claims: a city entrance or another
    gate of the hold, a palace, a jail, a temple, a Hall of the Dead or a
    room in the walls. Patrick, 23 December 2026: "the jails, dungeons, and jail cells
    need to be only claimable by a stweard just like the gates and
    palacles", and of the dungeons, "I was refering to the ones under a
    holds keep". Those are the hold's jails, the Dragonsreach Dungeon and the
    Castle Dour Dungeon among them, which JAIL_BUILDING lists. Their cells
    stay the guards' to lock (lockCell).
  */
  function isStewardsClaim(building) {
    return HOLDS_OWN.test(placeIs(building)) || isPalace(building) || !!jailOfBuilding(building);
  }

  // What a Steward's claim is, for what people are told about one.
  function stewardsClaimIs(building) {
    return isPalace(building) ? 'a palace' : jailOfBuilding(building) ? 'a jail' : OWN_KIND[placeIs(building).split(':')[0]];
  }

  function canClaimStewardsClaim(profileId, building) {
    return holdsOffice(profileId, 'steward', holdOfBuilding(building));
  }

  /*
    A steward ends a claim and sets rent only in their own hold (#2551): the
    Steward of the building's hold, or its Jarl, who keeps the hold too. Null
    when they may; otherwise what to tell them. Asked again at every press.
  */
  function notStewardHere(profileId, building) {
    var hold = holdOfBuilding(building);
    if (!hold) {
      return nameOf(building) + ' answers to no hold the server knows, so no steward ends a claim or sets rent there.';
    }
    if (isStewardOf(profileId, hold)) { return null; }
    var town = HOLD_TOWN[hold] || hold;
    return nameOf(building) + ' answers to ' + town + '. Only the Steward of ' + town + ' or its ' + seatTitle(hold) + ' ends a claim ' +
      'or sets rent there.';
  }

  /*
    STAFF AT ANY DOOR (#2551). Patrick, 17 October, decision 1, answer B:
    staff end claims and set rent at any building, the ones no hold covers
    included, and every such press is logged for staff. Staff hold no office
    by being staff (offices.md), so this is a power of its own and not an
    office: a staff member is never a Steward or a Jarl here, and a Steward
    or a Jarl is still of their own hold only.

    WHO IS STAFF is the test every staff command uses, asked of the chat
    block (__thornswoodIsStaff, which is isStaff there): the site's staff
    roles (the access.dev list in site/config.example.json, by devProfiles in
    allowed.json), the admins and the written thornswoodDevs list. And for a
    press, the staff block's own proof (unproven): a chat connection the
    voice service proved, and the launcher's pass on hand, whatever
    thornswoodRequirePass says.

    THE LOG is the staff log, the staff block's record: one line in
    thornswood.log and one in for-bot/moderation.log, which the Discord bot
    says in the staff channel (did evict, rent or norent). It names who
    pressed, whose claim, the building and its hold, what was set, and when
    (at). The press is refused when that log cannot be reached, so no staff
    press goes unlogged.

    Somebody who keeps the building's hold acts as its steward, as anybody
    who keeps it does; the staff power is for every other door.
  */
  function isStaffHere(profileId) {
    var f = g['__thornswoodIsStaff'];
    try { return g.__thornswoodStaffPermissions?g.__thornswoodStaffPermissions.allows(profileId,'claims','staff'):typeof f === 'function' && !!f(Number(profileId) || 0); } catch (e) { return false; }
  }

  /*
    How this press at this building is allowed: { as: 'steward' } for a
    steward of its hold, { as: 'staff' } for staff, or { why } to tell them.
    cmd is the queued line, for the staff block's proof.
  */
  function settleAs(profileId, building, cmd) {
    var notHere = notStewardHere(profileId, building);
    if (!notHere) { return { as: 'steward' }; }
    if (!isStaffHere(profileId)) { return { why: notHere }; }
    var st = g['__thornswoodStaff'];
    if (!st || typeof st.unproven !== 'function' || typeof st.record !== 'function') {
      return { why: 'The staff log is not loaded on this server, so no staff press is taken. Say so in the dev channel.' };
    }
    var unproven = st.unproven(cmd, profileId);
    if (unproven) { return { why: unproven }; }
    return { as: 'staff' };
  }

  /*
    NEVER YOUR OWN RENT (#4866). A rent press changes what somebody pays, so
    the one pressing is never the one who pays: not the same character, and
    not another character of the same Discord account. Rent paid on your own
    row would clear a debt with no gold handed to anybody, and No rent or Set
    rent on a place you hold would let you decide your own. The hold's other
    officer (its Steward or its Jarl) or staff does it, so two people are
    named, as the staff crafting card refuses a change on yourself.
  */
  function ownRent(profileId, payer) {
    return !!payer && officeAccountOf(profileId) === officeAccountOf(payer);
  }

  /* The building and its hold, as the staff log and the staff member read them. */
  function settleWhere(building) {
    var hold = holdOfBuilding(building);
    return nameOf(building) + (hold ? ', in ' + (HOLD_TOWN[hold] || hold) : ', which answers to no hold');
  }

  /* One staff press in the staff log (the staff block's record): who, what, whose claim, where, and when. */
  function staffRecord(did, actorId, profileId, building, held, why) {
    g['__thornswoodStaff'].record(did, Number(profileId) || 0, personName(actorId),
      Number(held.by) || 0, String(held.name || 'somebody'), why, 0,
      { building: building, buildingName: nameOf(building), hold: holdOfBuilding(building), as: 'staff' });
  }

  // ------------------------------------------------------------ the doors --

  /*
    The door somebody just opened, written on them.

    Called from onActivate for every door in the table, which is 4,891 of them,
    and it does two things: it is what /claim reads back, and it is what keeps a
    claim alive, because opening your own front door is what 'entering the house'
    means. The second one is why this writes the register at all.

    And then the line at the door (#1637), after the deed below may have moved
    the place, so the lock key offers what is true once the door is open.
  */
  function touched(actorId, doorDesc) {
    openedDoor(actorId, doorDesc);
    if (!buildingOf(doorDesc)) { return; }
    var mine = 0;
    try { mine = Number(mp.get(actorId, 'profileId')) || 0; } catch (e) { mine = 0; }
    doorLine(actorId, mine);
  }

  /*
    THE DOOR THEY ARE AT, written on them with the ground it stands on: what
    /claim, the lock key and the Office tab read back (here, groundHere).
    Opening a door writes it, and so does standing at one and looking at it
    (lookedAtDoor), which is the only way it is written from the outside.

    The ground the door stands on goes down with the door, because a home and
    its farm are ONE claim and the farm is the ground outside the front door.
    Patrick: "home and farm are the same property claim remember". It is read
    from the door, not from where the person stands when /claim is said,
    because by then they may have walked inside and the position would be the
    hallway. groundOf is the farming block's own, so the two halves of one
    claim are measured the same way.
  */
  function noteDoor(actorId, doorDesc) {
    var ground = null;
    var F = g.__thornswoodFarming;
    if (F && F.groundOf && buildingOf(doorDesc) !== 'testroom-house') {
      try { ground = F.groundOf(refrIdOfDoor(doorDesc)); } catch (e) { ground = null; }
    }
    try {
      mp.set(actorId, DOOR_PROPERTY, { door: doorDesc, at: Date.now(), ground: ground });
    } catch (e) {
      plog('could not write the door for', actorId.toString(16) + ':', e);
    }
  }

  /*
    A DOOR LOOKED AT FROM WHERE THEY STAND (#6980). Patrick, 26 Nov: "buildings
    arent claimable from the outside". The door was only written when it was
    opened, and opening a front door from the street is a load door: it takes
    them inside before they can press anything. So outside a building nobody
    holds, the line never said Claim. Coming out through the same door was the
    one way to get it outside.

    So the front plugin sends /doorlook and the id of the door under the
    crosshair, on the second look at it, the way it asks about a crop. The id
    is a hint and this is the gate, as for /moldhere: a door of a building
    this block knows, and the person standing at that very door by the
    server's own reckoning, MOLD_REACH, for the reasons given over it. Then
    the door is written as the one they are at and the line drawn for it.
    Only that: a look keeps no claim alive and presents no deed, which stay
    the acts of opening the door (openedDoor). Anything else is answered with
    nothing, which leaves the line as it was.
  */
  function lookedAtDoor(parts, actorId, profileId) {
    var raw = String((parts && parts[1]) || '');
    if (!/^[0-9a-f]{1,8}$/i.test(raw)) { return true; }
    var refrId = parseInt(raw, 16);
    var desc = '';
    try { desc = String(mp.getDescFromId(refrId) || ''); } catch (e) { desc = ''; }
    // A building's door, or a cell door, which a guard turns from outside the cell (#9062).
    if (!desc || (!buildingOf(desc) && !jailHoldOf(desc))) { return true; }
    var far = distanceTo(actorId, refrId);
    if (far < 0 || far > MOLD_REACH) { return true; }
    noteDoor(actorId, desc);
    doorLine(actorId, profileId);
    return true;
  }

  function openedDoor(actorId, doorDesc) {
    var building = buildingOf(doorDesc);
    if (!building) { return; }
    noteDoor(actorId, doorDesc);
    /*
      AND TELL THEM WHICH BUILDINGS ARE THEIRS (#6883), here and not on a
      tick: a door is where it matters, so somebody always has the current
      answer by the time they are inside. It is the same small write
      pushAll does when a claim changes.
    */
    var mine = 0;
    try { mine = Number(mp.get(actorId, 'profileId')) || 0; } catch (e) { mine = 0; }
    push(actorId, mine);

    // At a public dungeon's door, the base behind it (#9587): its people opening the door keep it.
    building = keyBuilding(building);
    var held = holderOf(building);
    try { mine = Number(mp.get(actorId, 'profileId')) || 0; } catch (e) { mine = 0; }

    /*
      THE DEED IS THE TITLE, AND UNTIL NOW THAT WAS ONLY A PROMISE.

      /claim already tells the person "Whoever carries it holds the place, so
      keep it somewhere a thief will not look", and nothing in the file did
      that: holderOf read the register and the register only, so a stolen deed
      was a piece of paper. Patrick asked for a thief who lifts the deed to
      take the house, and for the transfer to be an act at a door between two
      people rather than something an item does in a pocket.

      THIS IS THAT ACT. Carrying the deed and opening the door is the act. It
      cannot happen in a pocket, because it needs the door; it cannot be done
      from across the hold; and handing somebody the deed is the same gesture
      whether it is a sale, a gift or a theft, which is the point. The server
      does not need to tell those apart and should not try.

      WHY THE DOOR IS SAFE TO HANG IT ON, measured rather than assumed: a
      LOCKED door is never announced to this server at all, on purpose, so
      that Skyrim's own lockpicking keeps working. So every press that reaches
      here is a door that was already open to whoever pressed it. They own it,
      they were let in, they hold a key, or they picked it. A thief with the
      deed still has to get through the door, which is exactly the story
      Patrick described rather than a hole in it.

      THE OLD HOLDER IS TOLD, LATE AND IN THE WORLD (#2680). Until Patrick's
      decision 6B on #507 they were not told at all: they found out by trying
      their own door, with the deed gone from their pack because that is how
      it left, since a notice at the moment would turn a theft into an alarm
      system. It is still not one. A runner from the steward's office brings
      word deed.delayMinutes later, or when they are next in the world, and
      names nobody. See word to the holder.
    */
    if (mine && held && held.by !== mine && holdsDeed(actorId, building)) {
      var was = held.name;
      var now2 = Date.now();
      var who2 = 'somebody';
      try {
        var ap = mp.get(actorId, 'appearance');
        if (ap && ap.name) { who2 = String(ap.name); }
      } catch (e2) { }
      /*
        THE RENT STAYS ON THE BUILDING, AND WHAT WAS OWED STAYS OWED (#3893,
        Patrick, 27 Oct). This record used to be written with no rent on it,
        so handing the deed to another of your characters at the door ended
        both the rent a steward set and the debt. The rent goes on at the
        same amount and the same clock, so the next rent falls due the day it
        would have; the new holder starts at nothing owed, and what the old
        holder owed, counted up to now first, stays theirs in arrears.
      */
      var keepRent = null;
      if (held.rent) {
        keepOwed(building, held, now2);
        keepRent = { amount: Number(held.rent.amount) || 0, everyDays: Number(held.rent.everyDays) || 7,
                     owed: 0, since: Number(held.rent.since) || now2 };
      }
      // Keep the field and deed number with the building when it changes hands.
      // And its upkeep (#4564): a place in disrepair is still in disrepair in the next hands.
      claims[building] = { by: mine, name: who2, at: now2, touched: now2,
                           ground: held.ground,
                           upkeep: { until: upkeepUntil(held) } };
      if (held.deed) { claims[building].deed = held.deed; }
      if (keepRent) { claims[building].rent = keepRent; }
      save();
      hallMoved(building);
      pushAll();
      /*
        A NEW HOLDER, A NEW MASTER KEY (#2254). The claim above is a new
        record with no master on it, so the old holder's master key stopped
        opening anything the moment it was written: a master key works only
        while the person it was cut for holds the building. The one who holds
        it now is handed their own, the way a claim hands one with the deed.
      */
      var master2 = issueMaster(actorId, building, claims[building]);
      plog(who2, 'presented the deed at', nameOf(building), 'and now holds it',
           '(it was ' + was + '\'s)',
           master2 ? 'with master key no. ' + master2 : '');
      // The old holder is sent word of it (#2680).
      if (held.by) {
        var wordSaid = recordWord('deed', building, held.by, actorId, mine, now2);
        plog('word: the deed to', nameOf(building), 'presented by', who2, '(profile ' + mine + '), for',
             was, '(profile ' + held.by + '):', WORD_SAID[wordSaid] || wordSaid);
      }
      var told = 'You present the deed at ' + nameOf(building) +
                 '. It is yours now, and no longer ' + was + '\'s.' +
                 (master2 ? ' ' + masterHandedLine(building) : '');
      notify(actorId, told);
      say(actorId, told);
      return;
    }

    if (!held) { return; }
    /*
      A FACTION'S BASE (#8110): its Leader's character holds it, so when the
      Leader role is on another account now, that account's character opening
      the door takes it over, as the faction's book does; and anybody of the
      faction going in keeps it. See A FACTION'S BASE.
    */
    if (mine && held.faction && held.by !== mine && leadsFaction(mine, held.faction)) {
      var wasBy = held.by;
      held.by = mine;
      delete held.master;
      save();
      pushAll();
      plog(nameOf(building), 'is held for', factionName(held.faction), 'by profile', mine,
           'now, who holds its Leader role (it was profile ' + wasBy + ')');
    }
    if (mine && held.faction && held.by !== mine && factionMember(mine, held.faction) &&
        (Date.now() - held.touched) > 3600000) {
      held.touched = Date.now();
      save();
    }
    /*
      A HOLDING FROM BEFORE MASTER KEYS (#2254). A claim made before they
      existed was never handed one, so its holder is handed it at their own
      door, once: after that the claim names a master key and a lost one is
      cut again at a forge from the mold.
    */
    if (mine && held.by === mine && !held.master) {
      var late = issueMaster(actorId, building, held);
      if (late) {
        plog(held.name, 'was handed master key no.', late, 'to', nameOf(building),
             'at its door, a holding from before master keys');
        var lateLine = masterHandedLine(building);
        notify(actorId, lateLine);
        say(actorId, lateLine);
      }
    }
    // The holder is told when the place asks for its weekly upkeep (#4564).
    if (mine && held.by === mine) { upkeepAtDoor(actorId, building, held); }
    if (mine && held.by === mine && (Date.now() - held.touched) > 3600000) {
      // Once an hour at most. A door is opened a great many times and the
      // register does not need writing on every one of them.
      held.touched = Date.now();
      save();
    }
  }

  /** The form id of a placed door, or 0. */
  function refrIdOfDoor(doorDesc) {
    return idOf(doorDesc);
  }

  /** The ground written down beside the door they last opened, or null. */
  function groundHere(actorId) {
    var v = null;
    try { v = mp.get(actorId, DOOR_PROPERTY); } catch (e) { v = null; }
    if (!v || typeof v !== 'object') { return null; }
    if ((Date.now() - (Number(v.at) || 0)) > DOOR_MEMORY_MS) { return null; }
    return v.ground || null;
  }

  /** The building whose door has this form id, in hex the way the keys send it, or null. */
  function doorOfId(raw) {
    raw = String(raw || '');
    if (!/^[0-9a-f]{1,8}$/i.test(raw)) { return null; }
    var desc = '';
    try { desc = String(mp.getDescFromId(parseInt(raw, 16)) || ''); } catch (e) { desc = ''; }
    return desc ? buildingOf(desc) : null;
  }

  /** The building of the door they last opened, or null with the reason. */
  function here(actorId) { return buildingOf(doorAt(actorId)); }
  /** The door they last opened, or '' when that is too long ago. */
  function doorAt(actorId) {
    var v = null;
    try { v = mp.get(actorId, DOOR_PROPERTY); } catch (e) { v = null; }
    if (!v || typeof v !== 'object' || !v.door) { return ''; }
    return (Date.now() - (Number(v.at) || 0)) > DOOR_MEMORY_MS ? '' : String(v.door);
  }

  /*
    WHAT THE LOCK KEY DOES AT THE DOOR THEY LAST OPENED, written to them
    (#1637). The key is X unless it was rebound (LockKey), and it does what
    the line under the crosshair says and nothing else:

      x     'claim' when the building is unheld and their own claim is unused; 'lock' or 'unlock' when
            they may turn it that way (mayTurn: mayLock to lock, mayPass to
            unlock), which is who setLock lets turn it;
            '' for anybody else, which draws no line
      n     the building's name, for the line
      d     every door of the building as the form id the crosshair hands
            back, in hex, so the line is up at either half of a front door
      left  what is left of DOOR_MEMORY_MS, so the line goes when here()
            would stop taking that door as the one just opened

    The rules stay in claim() and setLock(), which the key's lines reach:
    this only says which of them the key will ask for. Written on every door
    of a building they open and after every press of the key, so the word on
    the line is the answer to the last thing that happened.

    A stamp rather than the clock alone, so two writes in one millisecond
    are still two changes to the script on the other end.
  */
  var doorLineStamp = 0;

  /* Whether this person's Claim would take the faction's Legend: cleared, and they lead one of its factions (#8110). */
  function factionClaimable(place, profileId) {
    var L = g.__thornswoodLegends;
    if (L.standing(place).state !== 'cleared') { return false; }
    var factions = L.placeFactions(place);
    for (var i = 0; i < factions.length; i++) {
      if (leadsFaction(profileId, factions[i])) { return true; }
    }
    return false;
  }

  function doorLine(actorId, profileId) {
    var v = null;
    try { v = mp.get(actorId, DOOR_PROPERTY); } catch (e) { v = null; }
    var since = (v && typeof v === 'object') ? Date.now() - (Number(v.at) || 0) : DOOR_MEMORY_MS;
    var building = (since < DOOR_MEMORY_MS && v.door) ? buildingOf(String(v.door)) : null;
    doorLineStamp = Math.max(doorLineStamp + 1, Date.now());
    var line = { at: doorLineStamp, x: '', n: '', d: [], left: 0 };
    /*
      A CELL DOOR, FOR A GUARD OF ITS HOLD (#502): the key locks or unlocks
      that one cell, and only it is under the line. Anybody else at a cell
      door is at a door of the jail building, as before.
    */
    var cellDoor = (since < DOOR_MEMORY_MS && v.door) ? String(v.door) : '';
    var cellHold = cellDoor ? jailHoldOf(cellDoor) : null;
    if (cellHold && isGuard(profileId, cellHold)) {
      line.x = cellLocked(cellDoor) ? 'unlock' : 'lock';
      line.n = 'the cell';
      line.left = DOOR_MEMORY_MS - since;
      // By plugin (#6245): the owner's script finds each in its own game.
      line.d.push(cellDoor);
    } else if (building && !nobodysPlace(keyBuilding(building))) {
      // At a public dungeon's door, the base behind it (#9587); the doors under the line stay the ones here.
      var keyed = keyBuilding(building);
      var held = holderOf(keyed);
      if (!held) {
        var legendPlace = factionLegendOf(keyed);
        // A cleared dungeon is offered to everybody: whoever is refused is told what its rule asks.
        var mayClaim = cleared().placeOf(keyed) ? true : heldAround(keyed) ? false
          : legendPlace ? factionClaimable(legendPlace, profileId)
          : (isStewardsClaim(keyed) ? canClaimStewardsClaim(profileId, keyed) : !ownClaimOf(profileId));
        if (mayClaim) line.x = 'claim';
      } else if (waysIn(keyed, lockAt(cellDoor)).length || isCopyBase(keyed)) {
        // A building whose every door is a way through has no lock to offer.
        var shut = buildingLocked(keyed, lockAt(cellDoor));
        if (mayTurn(actorId, profileId, keyed, !shut)) { line.x = shut ? 'unlock' : 'lock'; }
      }
      // Another faction's place, for one a party founded that stands in it (dungeon-claims.ts, TAKING).
      if (held && cleared().takeable(cleared().placeOf(keyed), actorId, profileId)) { line.x = 'claim'; }
      if (line.x) {
        line.n = line.x === 'claim' ? nameOf(keyed) : lockName(keyed, lockAt(cellDoor));
        line.left = DOOR_MEMORY_MS - since;
        // A claim is of every door. A lock is under the line at its own doors only.
        line.d = doorsOf(building).filter(function (d) { return line.x === 'claim' || lockAt(d) === lockAt(cellDoor); });
      }
    }
    try {
      mp.set(actorId, DOOR_LINE_PROPERTY, line);
    } catch (e) {
      plog('could not write the door line for', actorId.toString(16) + ':', e);
    }
  }

  /*
    The client half: the line, put where the front plugin reads it
    (lockKeyNow there). Its own clock starts when a new stamp
    arrives, because the server's clock and the client's are two clocks.
  */
  function doorLineScript() {
    return [
      '(function(){',
      '  try {',
      '    var v = ctx.value;',
      '    if (!v || typeof v !== "object") { return; }',
      '    var was = globalThis.thornswoodDoorLine;',
      '    if (was && was.stamp === v.at) { return; }',
      // The doors come by plugin (#6245); the front plugin compares hex.
      '    var hexOf = ' + clientHexOfDesc() + ';',
      '    var d = Array.isArray(v.d) ? v.d.map(function (x) { return hexOf(ctx.sp, x); }).filter(Boolean) : [];',
      '    globalThis.thornswoodDoorLine = { stamp: v.at, seen: Date.now(),',
      '      left: Number(v.left) || 0, x: String(v.x || ""), n: String(v.n || ""),',
      '      d: d };',
      '  } catch (e) { }',
      '})();'
    ].join('\n');
  }

  // ------------------------------------------------------------ the claim --

  /*
    The deed into the pack, named for the property.

    The name is the whole mechanism: one record, and the entry carries which
    building it is. addItem in the outer file does not write a name, so this
    writes the inventory itself, and it appends rather than stacking: two deeds
    to two houses are two entries and must never be one entry with a count of
    two, because then neither of them says which house it is.
  */
  function giveDeed(actorId, building) {
    var held = holderOf(building);
    if (!held) { return false; }
    var baseId = idOf(DEED);
    if (!baseId) {
      plog('no deed record in this load order, so nothing was handed over');
      return false;
    }
    var inv = null;
    try { inv = mp.get(actorId, 'inventory'); } catch (e) { inv = null; }
    var entries = (inv && inv.entries) || [];
    entries.push({ baseId: baseId, count: 1, name: deedLabel(building, held.deed) });
    try {
      mp.set(actorId, 'inventory', { entries: entries });
    } catch (e) {
      plog('could not hand over the deed:', e);
      return false;
    }
    return true;
  }

  /*
    /claim WHEN THEY ARE NOT AT A DOOR THE SERVER KNOWS (#2250).

    Everything that was not a door just opened used to go to farming, and
    farming's first question is the farmer gate. So /claim at a door the table
    does not know, or at a known door more than a minute after opening it,
    answered "Only a farmer can bring a crop in" to anybody who is not a
    farmer. Farming keeps every /claim that is about a field: one naming a crop
    plot, or a bare one with a plot in reach. The rest is answered here, about
    doors, and claims nothing.
  */
  function claimAway(parts, actorId, profileId, toProfile) {
    var F = g.__thornswoodFarming;
    var raw = (parts && parts[1]) ? String(parts[1]) : '';
    if (!F || typeof F.isPlotId !== 'function' || typeof F.plotNear !== 'function') { return false; }
    if (raw ? F.isPlotId(raw) : F.plotNear(actorId)) { return false; }
    var building = raw ? doorOfId(raw) : null;
    if (building) {
      toProfile(profileId, 'Open the door of ' + nameOf(building) + ' again and press the key ' +
                           'straight away. The server only takes the door you have just opened.');
    } else if (raw) {
      toProfile(profileId, 'That door does not belong to a building anybody can hold, so there ' +
                           'is nothing to claim at it.');
    } else {
      toProfile(profileId, 'Open the door of the building you mean first. That is how ' +
                           'the server knows which one it is.');
    }
    return true;
  }

  function claim(actorId, profileId, toProfile) {
    var building = keyBuilding(here(actorId));
    if (!building) {
      toProfile(profileId, 'Open the door of the building you mean first. That is how ' +
                           'the server knows which one it is.');
      return true;
    }
    var nobodys = nobodysPlace(building);
    if (nobodys) {
      toProfile(profileId, nobodys);
      return true;
    }
    var locked = eventLock(building);
    if (locked) {
      toProfile(profileId, locked);
      return true;
    }
    var held = holderOf(building);
    if (held && held.by === profileId) {
      toProfile(profileId, 'You already hold ' + nameOf(building) + '.');
      return true;
    }
    if (held) {
      var ruled = cleared().placeOf(building), taken = ruled ? cleared().take(ruled, actorId, profileId) : '';
      toProfile(profileId, taken || nameOf(building) + ' is held by ' + factionHolder(held, profileId) +
                           (held.faction && factionMember(profileId, held.faction) ? ', and you are one of them.' : '. Take it up with them, or with the court.'));
      return true;
    }
    var inside = insideHeld(building, profileId);
    if (inside) {
      toProfile(profileId, inside);
      return true;
    }
    return claimPlace(actorId, profileId, toProfile, building);
  }

  /*
    A ROOM INSIDE A BUILDING SOMEBODY HOLDS (#9586). A cellar or an upstairs
    entered only from inside a held building is its holder's (WHOSE STORAGE A
    HOUSE'S IS), so nobody claims it as a property of its own, and a Steward
    grants it to nobody. What whoever tries is told, or ''. A room somebody
    claimed by itself before this stays theirs until it lapses or is evicted.
  */
  function insideHeld(building, profileId) {
    var outer = heldAround(building);
    if (!outer) { return ''; }
    return holderOf(outer).by === profileId
      ? nameOf(building) + ' is part of ' + nameOf(outer) + ', which you hold, so it is yours already.'
      : nameOf(building) + ' is part of ' + nameOf(outer) + ', which ' + holderOf(outer).name + ' holds. Take it up with them, or with the court.';
  }

  /* The claim itself, once nobody holds the place: at its door, or for a camp at a chest there. */
  function claimPlace(actorId, profileId, toProfile, building) {
    var ruled = cleared().placeOf(building), camp = cleared().isCamp(building);
    if (ruled) {
      var may = cleared().mayClaim(ruled, actorId, profileId);
      if (may.why) {
        toProfile(profileId, may.why);
        return true;
      }
      if (may.staff) {
        toProfile(profileId, g.__thornswoodBooks.askPlace(may.faction, profileId, ruled, 0, 'They cleared it, and nobody holds it.'));
        return true;
      }
      if (may.faction) {
        toProfile(profileId, claimedForFaction(ruled, may.faction, profileId));
        return true;
      }
    }
    // A room of a faction's Legend is the faction's to take (#8110). See A FACTION'S BASE.
    if (factionLegendOf(building)) {
      toProfile(profileId, claimForFaction(building, profileId));
      return true;
    }
    var stewards = isStewardsClaim(building);
    if (stewards && !canClaimStewardsClaim(profileId, building)) {
      toProfile(profileId, 'Only the steward of this hold can claim ' + stewardsClaimIs(building) + '.');
      return true;
    }
    // A city's entrances, its palace and its jail are claimed through the
    // office, separately from a home (#5969).
    var own = stewards ? null : ownClaimOf(profileId);
    if (own) {
      toProfile(profileId, 'You hold ' + nameOf(own) + ' already, and a character claims one property of their ' +
                           'own. ' + (ruled ? 'Give it up on the property page of K first.' : 'The Steward of ' + (HOLD_TOWN[holdOfBuilding(building)] || 'the hold') +
                           ' can grant you ' + nameOf(building) + ' instead.'));
      return true;
    }
    var who = 'somebody';
    try {
      var a = mp.get(actorId, 'appearance');
      if (a && a.name) { who = String(a.name); }
    } catch (e) { }

    var now = Date.now();
    /*
      ONE RECORD FOR THE HOUSE AND THE GROUND IT STANDS ON. Patrick asked for
      the farm and the property to be one thing in the code and not only one
      thing in the rules, and this is that: the claim carries where the door is,
      and the farming block asks this block whether a plot is inside somebody's
      property before it looks at its own claims at all.

      A building whose door stands indoors, a cellar hatch or an inn's upstairs,
      records no ground. That is right rather than a gap: there is no farm
      outside an inn's landing.
    */
    var ground = camp ? null : groundHere(actorId);
    var deed = deedCut + 1;
    if (!Number.isSafeInteger(deed)) {
      plog('could not number a new deed for', nameOf(building));
      toProfile(profileId, 'The register could not number the deed. Ask staff to check it.');
      return true;
    }
    claims[building] = { by: profileId, name: who, at: now, touched: now,
                         ground: ground, deed: deed,
                         upkeep: { until: now + UPKEEP_WEEK_MS } };
    deedCut = deed;
    if (!save()) {
      delete claims[building];
      deedCut--;
      toProfile(profileId, 'The register could not save your claim. Ask staff to check it.');
      return true;
    }
    // A new claim is not locked, so nothing anybody sees changes yet. The push
    // is here anyway because the claim is the moment the building stops being
    // nobody's, and a view that is right from the first second costs one write.
    houseTakesStorage(building);
    if (ruled) { cleared().claimed(ruled); }
    pushAll();
    // A camp has no door, so no deed is presented there and no key turns: it is held by the register alone.
    if (camp) {
      plog(who, 'claimed', nameOf(building));
      toProfile(profileId, 'You claim ' + nameOf(building) + '. The storage there is yours with it, and nothing that fought there comes back while you hold it. ' +
                'Open a chest there at least once every ' + lapseDays() + ' days or it goes back.');
      redrawPanel(actorId);
      return true;
    }
    var handed = giveDeed(actorId, building);
    // The master key comes with the deed (#2254). See MASTER KEYS.
    var master = handed ? issueMaster(actorId, building, claims[building]) : 0;
    plog(who, 'claimed', nameOf(building), handed ? 'and took the deed' : 'and got no deed',
         master ? 'and master key no. ' + master : '');
    toProfile(profileId, 'You claim ' + nameOf(building) + '. ' +
              (building === 'testroom-house' || isGate(building) ? '' : 'The storage inside it and around it is yours with it. ') +
              (handed ? 'The deed is in your pack. Whoever carries it holds the place, ' +
                        'so keep it somewhere a thief will not look. '
                      : 'The deed could not be handed over, so tell staff with /helpme. ') +
              (master ? masterHandedLine(building) + ' ' : '') +
              'Go in at least once every ' + lapseDays() + ' days or it goes back.');
    return true;
  }

  /*
    A claim at a room of a faction's Legend that nobody holds (#8110): only
    once the place is cleared, and only by a Leader of one of its factions,
    for the faction. Answers what the person is told.
  */
  function claimForFaction(building, profileId) {
    var L = g.__thornswoodLegends;
    var place = factionLegendOf(building);
    var factions = L.placeFactions(place);
    var either = L.eitherFaction(factions);
    var stand = L.standing(place);
    if (stand.state !== 'cleared') {
      return nameOf(building) + ' is a Legend only ' + either + ' may fight for, and whichever clears it ' +
             'takes it as its base. Nobody claims it before then.';
    }
    for (var i = 0; i < factions.length; i++) {
      if (!leadsFaction(profileId, factions[i])) { continue; }
      var n = grantFaction(L.roomsOf(place), factions[i], profileId);
      if (!n) { return 'The register could not save the claim. Ask staff to check it.'; }
      return 'You claim ' + place + ' for ' + factionName(factions[i]) + '. Its people pass its locked doors, ' +
             'and somebody of ' + factionName(factions[i]) + ' must go in at least once every ' + lapseDays() +
             ' days or it goes back.';
    }
    return 'Only a Leader of ' + either + ' claims ' + place + ', for their faction.';
  }

  /* A cleared dungeon taken for a faction by its rule (#9586): held as a faction's base is. */
  function claimedForFaction(ruled, faction, profileId) {
    var own = founded(faction);
    if (!grantFaction([ruled.key], faction, own ? own.owner : profileId)) { return 'The register could not save the claim. Ask staff to check it.'; }
    houseTakesStorage(ruled.key);
    cleared().claimed(ruled);
    return 'You claim ' + ruled.name + ' for ' + factionName(faction, profileId) + '. Its people pass its locked doors, ' +
           'and somebody of ' + factionName(faction, profileId) + ' must go in at least once every ' + lapseDays() + ' days or it goes back.';
  }

  /* Who holds one of those places, for staff: { at, key, name, people: [{ pid }] }, or null. */
  function placeHolder(key) {
    var c = holderOf(key);
    if (!c) { return null; }
    var own = founded(c.faction);
    return { at: c.at, key: c.faction || '', name: factionHolder(c, 'staff'), people: (own ? own.people : [c.by]).map(function (pid) { return { pid: pid }; }) };
  }
  function holdsPlace(key, pid) {
    var c = holderOf(key);
    return !!c && (c.by === pid || (!!c.faction && factionMember(pid, c.faction)));
  }
  /* Staff approved one for a founded faction (founding.ts), taken from whoever holds it. */
  function grantPlace(key, faction, pid) {
    var held = holderOf(key);
    if (!grantFaction([key], faction, pid)) { return false; }
    if (held) {
      keepOwed(key, held, Date.now());
      save();
      if (!lockBuilding(key, false)) { plog('the doors of', nameOf(key), 'could not all be unlocked as it changed hands'); }
      hallMoved(key);
    }
    houseTakesStorage(key);
    cleared().claimed(cleared().placeOf(key));
    return true;
  }
  /* A founded faction is over: holderOf ends what was held for it. */
  function freePlaces() { Object.keys(claims).forEach(holderOf); }

  /*
    ONE PROPERTY OF THEIR OWN (#6894, Patrick, 26 Nov). One character
    claimed two Whiterun farm plots and a tavern. A character claims one
    property at its door; a steward grants any more (grant, below). So a
    claim is refused while the character holds a building it did not get by
    a steward's grant. A farm is no property claim: plots are farming's, and
    a field on a held property answers to the house (claimCovering), so
    its holder works every plot on it. A deed carried through
    the door is no claim either: whoever presents it holds the place, and a
    grant does not go with the deed, so the place counts for its new holder.
    A city entrance, a palace or a jail is the Steward's office's, not their
    own property (#5969). Claims made before the rule stay until they lapse
    or are evicted.
  */
  function ownClaimOf(profileId) {
    for (var b in claims) {
      if (!Object.prototype.hasOwnProperty.call(claims, b)) { continue; }
      var c = claims[b];
      if (c.by !== profileId || c.granted || c.faction || isStewardsClaim(b) || !holderOf(b)) { continue; }
      return b;
    }
    return null;
  }

  /*
    A STEWARD GIVES A PLACE, AND TAKES ONE BACK (#6894, #10371). Patrick, 27
    December 2026: "only stewards can claim and than give them", and "they
    should be able to give any place to someone else, evict someone and take
    it back". On Door, under Office in the Esc menu, each place of the hold
    has on its card:

      Give       /office grant <profile> <place>: it is that person's as their
                 own claim would make it, with a new deed number, the deed and
                 the master key in their pack, the ground outside its door and
                 the same lapse. Whoever held it loses it, and is told. The
                 rent and the upkeep go on; what was owed stays owed by whoever
                 owed it.
      Evict      /evict <place>: nobody holds it (evict, below).
      Take back  /office take <place>: the Steward holds it, with a new deed.

    What a Steward gives, or takes, is marked granted, so it is never the one
    property its holder claims of their own. Staff give and evict at any
    door, and it goes in the staff log; a place only its Steward claims is the
    Steward's to give and nobody else's.
  */
  function settledPlace(parts, at, actorId, profileId, toProfile, cmd) {
    // The one picked on the Steward's Places page, or the door just opened.
    var building = parts && parts[at] ? String(parts[at]) : here(actorId);
    if (parts && parts[at] && !settledByName(profileId, building)) {
      toProfile(profileId, 'Only its hold\'s Steward or staff may give that place.');
      return null;
    }
    if (!building) {
      toProfile(profileId, OFFICE_AT_DOOR);
      return null;
    }
    building = keyBuilding(building);
    var how = settleAs(profileId, building, cmd);
    var why = how.why || nobodysPlace(building) || notGiven(building);
    if (!why && isStewardsClaim(building) && !canClaimStewardsClaim(profileId, building)) {
      why = 'Only the Steward of ' + (HOLD_TOWN[holdOfBuilding(building)] || 'its hold') + ' gives ' + stewardsClaimIs(building) + '.';
    }
    if (why) {
      toProfile(profileId, why);
      return null;
    }
    return { building: building, as: how.as };
  }

  /* Why this place is not a Steward's to give, whoever holds it, or ''. */
  function notGiven(building) {
    var c = holderOf(building);
    if (cleared().placeOf(building)) { return nameOf(building) + ' is claimed where it stands, by its own rule, so no Steward gives it.'; }
    if (c && c.faction) { return nameOf(building) + ' is ' + c.name + '\'s base, so no Steward gives it.'; }
    if (factionLegendOf(building)) { return nameOf(building) + ' goes to the faction that clears it, so no Steward gives it.'; }
    return '';
  }

  /*
    The place is somebody's from now, by an office's hand: a new record with a
    new deed number. What the last holder owed stays theirs (#3893), and the
    rent and the upkeep stay on the building. Answers whether it was saved.
  */
  function handOver(building, pid, name, granted, keepRent) {
    var held = holderOf(building), now = Date.now(), deed = deedCut + 1;
    if (!Number.isSafeInteger(deed)) {
      plog('could not number a new deed for', nameOf(building));
      return false;
    }
    var debts = Object.prototype.hasOwnProperty.call(arrears, building) ? JSON.stringify(arrears[building]) : null;
    var rent = held && held.rent ? Object.assign({}, held.rent) : null;
    if (held) { keepOwed(building, held, now); }
    claims[building] = { by: pid, name: name, at: now, touched: now, ground: held ? held.ground : groundOutside(building), deed: deed,
                         granted: { by: granted.by, name: granted.name, at: now },
                         upkeep: { until: held ? upkeepUntil(held) : now + UPKEEP_WEEK_MS } };
    if (rent && keepRent) { claims[building].rent = { amount: held.rent.amount, everyDays: held.rent.everyDays, owed: 0, since: held.rent.since }; }
    deedCut = deed;
    if (!save()) {
      if (held) { claims[building] = held; } else { delete claims[building]; }
      if (rent) { held.rent = rent; }
      deedCut--;
      if (debts === null) { delete arrears[building]; } else { arrears[building] = JSON.parse(debts); }
      return false;
    }
    if (held) { hallMoved(building); }
    houseTakesStorage(building);
    pushAll();
    return true;
  }

  /* The ground outside a building's street door, for a claim made away from it, or null when every door of it stands indoors. */
  function groundOutside(building) {
    if (building === ROOM_HOUSE) { return null; }
    var F = g.__thornswoodFarming, doors = F && F.groundOf ? doorsOf(building) : [];
    for (var i = 0; i < doors.length; i++) {
      var ground = F.groundOf(refrIdOfDoor(doors[i]));
      if (ground && !isRoom(ground.cell)) { return ground; }
    }
    return null;
  }

  function grant(parts, actorId, profileId, toProfile, cmd) {
    var at = settledPlace(parts, 3, actorId, profileId, toProfile, cmd);
    if (!at) { return true; }
    var building = at.building, held = holderOf(building);
    var pid = Number((parts && parts[2]) || 0) || 0;
    var them = (pid > 0 && Math.floor(pid) === pid && pid !== profileId) ? onlineActorOf(pid) : 0;
    if (!them) {
      toProfile(profileId, 'Pick somebody near you on Places, under Office in the Esc menu.');
      return true;
    }
    var whoName = personName(them), by = personName(actorId);
    if (!besideThem(actorId, them)) {
      toProfile(profileId, whoName + ' is not near you. Whoever you give a place to has to be there with you.');
      return true;
    }
    var lockedGrant = eventLock(building);
    if (lockedGrant) {
      toProfile(profileId, lockedGrant);
      return true;
    }
    if (held && held.by === pid) {
      toProfile(profileId, whoName + ' holds ' + nameOf(building) + ' already.');
      return true;
    }
    if (!held && heldAround(building)) {
      toProfile(profileId, nameOf(building) + ' is part of ' + nameOf(heldAround(building)) + ', which somebody holds, so it goes with that.');
      return true;
    }
    if (!handOver(building, pid, whoName, { by: profileId, name: by }, true)) {
      toProfile(profileId, NOT_SAVED);
      return true;
    }
    var handed = giveDeed(them, building);
    var master = handed ? issueMaster(them, building, claims[building]) : 0;
    if (at.as === 'staff') {
      staffRecord('grant', actorId, profileId, building, claims[building], settleWhere(building));
    }
    plog(by, at.as === 'staff' ? 'as staff' : 'as steward', 'granted', nameOf(building), 'to', whoName,
         '(profile ' + pid + ')', held ? 'in place of ' + held.name + ' (profile ' + held.by + ')' : '',
         handed ? 'with the deed' : 'and no deed could be handed over', master ? 'and master key no. ' + master : '');
    toProfile(profileId, 'You grant ' + nameOf(building) + ' to ' + whoName + '.' +
              (held && held.by !== profileId ? ' ' + held.name + ' no longer holds it.' : '') +
              (handed ? ' The deed is in their pack.' : ' The deed could not be handed over, so tell staff with /helpme.') +
              (at.as === 'staff' ? ' It is in the staff log.' : ''));
    toProfile(pid, by + ' grants you ' + nameOf(building) + '. ' +
              (handed ? 'The deed is in your pack. Whoever carries it holds the place, ' +
                        'so keep it somewhere a thief will not look. '
                      : 'The deed could not be handed over, so tell staff with /helpme. ') +
              (master ? masterHandedLine(building) + ' ' : '') +
              'Go in at least once every ' + lapseDays() + ' days or it goes back.');
    if (held && held.by !== profileId) { tellLost(building, held, profileId, at.as); }
    redrawPanel(actorId);
    redrawPanel(them);
    return true;
  }

  /* The Steward takes the place into their own hands, from whoever has it. */
  function takeBack(parts, actorId, profileId, toProfile, cmd) {
    var at = settledPlace(parts, 2, actorId, profileId, toProfile, cmd);
    if (!at) { return true; }
    var building = at.building, held = holderOf(building), name = personName(actorId);
    var why = at.as !== 'steward' ? 'Only its hold\'s Steward takes a place back. Staff evict.'
      : held && held.by === profileId ? 'You hold ' + nameOf(building) + ' already.'
      // A home nobody holds is claimed at its door, one to a character (#6894): this is no way round that.
      : eventLock(building) ? eventLock(building)
      : !held && !isStewardsClaim(building) ? 'Nobody holds ' + nameOf(building) + ', so there is nobody to take it back from.'
      : !held && heldAround(building) ? insideHeld(building, profileId)
      : !held && !atItsDoor(actorId, building) ? 'Stand at a door of ' + nameOf(building) + ' to claim it.'
      : handOver(building, profileId, name, { by: profileId, name: name }, false) ? '' : NOT_SAVED;
    if (why) {
      toProfile(profileId, why);
      return true;
    }
    var handed = giveDeed(actorId, building);
    if (handed) { issueMaster(actorId, building, claims[building]); }
    plog(name, 'as steward took', nameOf(building), held ? 'back from ' + held.name + ' (profile ' + held.by + ')' : 'which nobody held',
         handed ? 'with the deed' : 'and no deed could be handed over');
    toProfile(profileId, (held ? 'You take ' + nameOf(building) + ' back from ' + held.name : 'You claim ' + nameOf(building)) + '.' +
              (handed ? ' The new deed is in your pack.' : ' The deed could not be handed over, so tell staff with /helpme.') +
              (held ? ' What is inside is untouched, and any key they hold still works.' : ''));
    if (held) { tellLost(building, held, profileId, at.as); }
    redrawPanel(actorId);
    return true;
  }

  /* Whoever lost a place to the office is told: now, or by a runner when they are next in the world. */
  function tellLost(building, held, by, as) {
    if (!(held.by > 0) || held.by === by) { return; }
    var line = (as === 'staff' ? 'Staff end' : 'The Steward ends') + ' your claim on ' + nameOf(building) + '. Your deed and master key no longer work for it. ' +
               'What is inside stays inside' + (held.rent ? ', and rent you owed on it stays owed.' : '.');
    if (onlineActorOf(held.by)) { tellPid(held.by, line); return; }
    var now = Date.now();
    wordBook.list.push({ kind: 'office', building: building, holder: held.by, by: [], at: now, last: now, count: 1, due: now, looks: [], sent: 0 });
    save();
  }

  /*
    WHO HAS TO BE WHERE (#9586). Patrick, 27 December 2026, on the Steward's
    page: "only list people nearby so they have to be present, to remove they
    person being removed can be anywhere", and a place "will stiol be listed
    but claim will be blocked if not nearby". Near is what the Near you list
    calls near (social.ts, together), and somebody out of sight is on neither
    list. A place is claimed from the page at one of its doors, as near as the
    lock key has to be to claim it there (MOLD_REACH).
  */
  function besideThem(actorId, other) {
    var tools = g.__thornswoodStaffTools;
    return g.__thornswoodSocial.together(actorId, other) && !(tools && tools.isInvisible && tools.isInvisible(other));
  }
  function atItsDoor(actorId, building) {
    return doorsOf(building).some(function (d) {
      var id = idOf(d), far = id ? distanceTo(actorId, id) : -1;
      return far >= 0 && far <= MOLD_REACH;
    });
  }

  /* What Places, under Office, offers for a place of the hold: Give, and taking it into the Steward's own hands. */
  function mayGive(profileId, building) {
    return !nobodysPlace(building) && !notGiven(building) && (!!holderOf(building) || !heldAround(building)) &&
      (!isStewardsClaim(building) || canClaimStewardsClaim(profileId, building));
  }
  function mayTake(profileId, building) {
    var held = holderOf(building);
    return mayGive(profileId, building) && (held ? held.by !== profileId : isStewardsClaim(building));
  }

  /** What this person holds, said plainly. */
  function deeds(actorId, profileId, toProfile) {
    var mine = [];
    for (var b in claims) {
      if (!Object.prototype.hasOwnProperty.call(claims, b)) { continue; }
      if (holderOf(b) && claims[b].by === profileId) { mine.push(placeOf(b)); }
    }
    if (!mine.length) {
      toProfile(profileId, 'You hold nothing. Open the door of a building nobody holds and ' +
                           'press the key the line under the crosshair names: it costs nothing.');
      return true;
    }
    mine.sort();
    toProfile(profileId, 'You hold ' + mine.join(', ') + '. Go in at least once every ' +
                         lapseDays() + ' days or it goes back.');
    return true;
  }

  // ------------------------------------------------------- locks and keys --
  /*
    THE TWO RECORDS, both named per instance the way the deed is. A key to
    Breezehome and a key to Honeyside are the same record wearing two names.
  */
  var KEY = '15494:Thornswood-Content.esp';
  var MOLD = '15495:Thornswood-Content.esp';

  /* Where the bench somebody just pressed is written, the same way a door is,
     because cutting a key happens at a forge and the engine has already said
     which bench they touched. CraftingSmithingForge is the keyword every one of
     our tool recipes stands on. */
  var BENCH_PROPERTY = 'thornswoodBench';
  var FORGE = '88105:Skyrim.esm';

  /*
    HOW A LOCK WORKS HERE (#9062). Patrick, 14 Dec: "if it's locked it should
    be locked for everyone", and "if it gets picked or unlocked it should be
    unlocked for everyone". So a claimed building's lock, a cell's and claimed
    storage's are the one lock the server keeps for every door and container
    (the engine's MpObjectReference::IsLocked, read and turned here through
    the isLocked property). The server tells every game near it, so the
    lockpicking game appears for anybody at a locked door, refuses a press on
    a lock that is shut, keeps it over a restart, and opens it for everybody
    when somebody picks it or carries its key.

    Until then each person's game was told which doors were shut to them
    alone, so a holder walked through their own locked door while everybody
    else found it locked, and a lock one person picked stayed locked for the
    next. That per-person list and the script that locked each game's copy are
    gone. What is per person is only who may turn a lock: the holder, a key,
    the deed or the master key turn a building's with the lock key at its door
    (setLock), a guard of the hold turns a cell's (lockCell), and the holder
    turns their storage's (storageLock).

    A LOCK KEEPS PEOPLE OUT AND NEVER SHUTS THEM IN. The game keeps one lock
    for both halves of a door that teleports (measured 30 Nov, #7029), so a
    house locked from the street is locked from the hallway too. Patrick, 14
    Dec, on the page: "they can exit the door but it won't unlock it, just
    locked only from the outside". So each way out of a building has a latch
    (the engine's lockLatch, MpObjectReference::HasLockLatch): anybody inside
    goes out through it while the lock is shut, and it stays locked behind
    them. lockBuilding sets the latch when it locks. A cell is the one lock
    that is meant to shut people in, so a cell door has no latch.
  */

  /*
    THE BUILDINGS A CHARACTER HOLDS, AS THEIR INTERIOR CELLS (#6883), for the
    client to make each building and what is in it theirs, so its storage is
    not theft. Visible to its owner only. The front plugin's
    __thornswoodOwnCells takes the list and gives back any cell no longer in
    it. A stamp, so a list that changed is handed over on the next frame and
    an unchanged one costs a comparison.
  */
  var OWN_PROPERTY = 'thornswoodOwnCells';

  function ownScript() {
    return [
      '(function(){',
      '  try {',
      '    var v = ctx.value;',
      '    if (!v || !Array.isArray(v.own)) { return; }',
      '    var st = ctx.state;',
      '    if (st && st.thornswoodOwnStamp === v.at) { return; }',
      '    if (st) { st.thornswoodOwnStamp = v.at; }',
      // The cells come by plugin (#6245), as this game's form ids.
      '    var idOfDesc = ' + clientIdOfDesc() + ';',
      '    var own = v.own.map(function (d) { return idOfDesc(ctx.sp, d); }).filter(Boolean);',
      '    globalThis.__thornswoodPropertyOwn = own;',
      '    if (typeof globalThis.__thornswoodOwnCells === "function") { globalThis.__thornswoodOwnCells(own); }',
      // The plugin's hook is guard()ed and logs its own failure.
      '  } catch (e) { }',
      '})();'
    ].join('\n');
  }

  /* Whether the server keeps this door or container locked, by its plugin form (#6245). */
  function lockedNow(desc) {
    var id = idOf(desc);
    if (!id) { return false; }
    try { return mp.get(id, 'isLocked') === true; } catch (e) {
      plog('could not read the lock of', desc + ':', e);
      return false;
    }
  }

  /* Lock or unlock one door or container for everybody. Answers whether the server took it. */
  function turnLock(desc, on) {
    var id = idOf(desc);
    if (!id) { return false; }
    try {
      mp.set(id, 'isLocked', !!on);
      return true;
    } catch (e) {
      plog('could not', on ? 'lock' : 'unlock', desc + ':', e);
      return false;
    }
  }

  /* How hard one door's lock is to open, in the game's own levels. Answers whether the server took it. */
  function setLockLevel(desc, level) {
    try {
      mp.callPapyrusFunction('method', 'ObjectReference', 'SetLockLevel', { type: 'form', desc: desc }, [level]);
      return true;
    } catch (e) {
      plog('could not set the lock level of', desc + ':', e);
      return false;
    }
  }

  /*
    A GATE HAS A LOCK OF ITS OWN (#9586). Patrick, 27 December 2026, of the
    gates of the cities and the holds: "They should all be lockable". A
    building is locked at its doors, and each gate that goes with it at that
    gate, so a house stays open while its yard is shut. lockAt says which lock
    a door turns: a gate's site, or '' for the building's own. Everything
    below that takes an at means the lock of a building's doors without one,
    and a hold's gate is all gate.
  */
  function lockAt(doorDesc) {
    var site = Object.prototype.hasOwnProperty.call(BUILDING_BY_DOOR, doorDesc) ? BUILDING_BY_DOOR[doorDesc] : '';
    return site && isGate(site) ? site : '';
  }
  function lockOf(building, at) { return at || (isGate(building) ? building : ''); }
  /* What a lock is called: the building's name, or whose gate it is. */
  function lockName(building, at) { return nameOf(building) + (at && at !== building ? '\'s gate' : ''); }

  /*
    A building's ways in at one lock: its doors that are neither a way out
    (WAY_OUT) nor a cell door, which is the cell lock's. Locking these locks
    the building, the inside half of a front door with them, since the pair is
    one lock.
  */
  function waysIn(building, at) {
    var doors = doorsOf(building), out = [];
    for (var i = 0; i < doors.length; i++) {
      if (!idOf(doors[i]) || wayOut(doors[i]) || jailHoldOf(doors[i]) || lockAt(doors[i]) !== lockOf(building, at)) { continue; }
      out.push(String(doors[i]));
    }
    return out;
  }

  /* Whether a building, or one gate of it, is locked: any of its ways in the server keeps locked. */
  function buildingLocked(building, at) {
    if (isCopyBase(building)) {
      var rooms = copyBaseRooms(building);
      for (var r = 0; r < rooms.length; r++) {
        if (Object.prototype.hasOwnProperty.call(claims, rooms[r]) && claims[rooms[r]].locked === true) { return true; }
      }
      return false;
    }
    var doors = waysIn(building, at);
    for (var i = 0; i < doors.length; i++) {
      if (lockedNow(doors[i])) { return true; }
    }
    return false;
  }

  /*
    Lock or unlock every way in of a building. Answers whether the server
    took every one. Locking it latches its ways out first (latchWaysOut), so
    nobody inside is shut in. A gate that swings has no inside and no latch:
    it is one door from both sides, and shut for both.
  */
  function lockBuilding(building, on, at) {
    if (isCopyBase(building)) { return lockCopyBase(building, on); }
    var doors = waysIn(building, at), ok = true;
    if (on && !latchWaysOut(building, at)) { return false; }
    for (var i = 0; i < doors.length; i++) {
      if ((on && !shutDoor(doors[i])) || !turnLock(doors[i], on)) { ok = false; }
    }
    return ok;
  }

  /* A gate standing open is swung shut before its lock turns: a press on a locked one is refused, so it would stand open and locked. */
  function shutDoor(desc) {
    var id = idOf(desc);
    try {
      if (mp.get(id, 'isOpen') === true) { mp.set(id, 'isOpen', false); }
      return true;
    } catch (e) {
      plog('could not shut', desc + ':', e);
      return false;
    }
  }

  /*
    The register's lock on every held room of a base in a tier copy (#9587).
    Answers whether it was saved; a save that failed leaves each as it was.
  */
  function lockCopyBase(building, on) {
    var rooms = copyBaseRooms(building), was = {}, changed = false;
    for (var i = 0; i < rooms.length; i++) {
      if (!Object.prototype.hasOwnProperty.call(claims, rooms[i])) { continue; }
      was[rooms[i]] = claims[rooms[i]].locked === true;
      if (was[rooms[i]] === !!on) { continue; }
      if (on) { claims[rooms[i]].locked = true; } else { delete claims[rooms[i]].locked; }
      changed = true;
    }
    if (!changed || save()) { return true; }
    for (var k in was) {
      if (!Object.prototype.hasOwnProperty.call(was, k)) { continue; }
      if (was[k]) { claims[k].locked = true; } else { delete claims[k].locked; }
    }
    return false;
  }

  /*
    The latch on every way out of a building that is no cell door: anybody
    inside goes out through it while the lock is shut, and it stays locked
    (HOW A LOCK WORKS HERE). The engine keeps a latch only on a door that
    teleports and saves it, so setting it again changes nothing. Answers
    whether the server took every one.
  */
  function latchWaysOut(building, at) {
    var doors = doorsOf(building), ok = true;
    for (var i = 0; i < doors.length; i++) {
      var id = idOf(doors[i]);
      if (!id || !wayOut(doors[i]) || jailHoldOf(doors[i]) || lockAt(doors[i]) !== lockOf(building, at)) { continue; }
      try { mp.set(id, 'lockLatch', true); } catch (e) {
        plog('could not latch', doors[i], 'of', nameOf(building) + ':', e);
        ok = false;
      }
    }
    return ok;
  }

  /*
    THE HOUSES OF A CITY AN EVENT HOLDS ARE SHUT (#10494). Patrick, 28 Dec
    2026: "go ahead and lock the doors, start the events over the places make
    them all unclaimble". The world events block asks shutPlan, as such an
    event goes on, which doors that is: the ways in of every building there
    that somebody could claim, but for those the event itself uses (open) and
    the city's own gates. It keeps the answer, and has turnShut turn them and
    openShut put each back as it was once the city is free.

    A door shut so takes a key nobody has (REQUIRES_KEY), because a lock that
    can be picked opens the house for everybody. Each row keeps what the door
    was before: { door, far, level, locked, latched }.

    NOBODY IS SHUT IN. The far half of every door shut, by its record, is
    latched: whoever is inside goes out through it. That is each door's own far half,
    where latchWaysOut takes the ways out of one building, because a door
    between two rooms of a hall is a way in to both. And a door that stands
    in a room that stays open and is not the event's (a dungeon under the
    city) is left as it is, since it may be the only way out of there.
  */
  var REQUIRES_KEY = 255;
  function shutPlan(spec) {
    var look = g.__thornswoodLookups, rows = [];
    if (!look || !look.farHalf) { throw new Error('the door records are not read on this server'); }
    var houses = spec.buildings.filter(function (b) { return spec.open.indexOf(b) < 0 && !isCityEntrance(b) && !nobodysPlace(b); });
    var from = spec.grounds.concat(spec.open, houses);
    houses.forEach(function (b) {
      waysIn(b).forEach(function (d) {
        try {
          var id = idOf(d);
          if (from.indexOf(String(mp.get(id, 'worldOrCellDesc') || '')) < 0) { return; }
          var far = look.farHalf(d);
          rows.push({ door: d, far: far, locked: mp.get(id, 'isLocked') === true, latched: !!far && mp.get(idOf(far), 'lockLatch') === true,
                      level: Number(mp.callPapyrusFunction('method', 'ObjectReference', 'GetLockLevel', { type: 'form', desc: d }, [])) || 0 });
        } catch (e) { plog('could not read the door', d, 'of', nameOf(b) + ', so it stays as it is:', e); }
      });
    });
    return rows;
  }
  /* Shuts them. Doing it again changes nothing, so a stop halfway is made good at the next start. */
  function turnShut(rows) {
    rows.forEach(function (r) {
      try {
        if (r.far) { mp.set(idOf(r.far), 'lockLatch', true); }
      } catch (e) { plog('could not latch', r.far + ', so', r.door, 'stays open:', e); return; }
      // A lock the game itself put there is shut already, and stays the game's.
      if (setLockLevel(r.door, REQUIRES_KEY) && !r.locked) { turnLock(r.door, true); }
    });
  }
  /* Puts them back. Answers the rows that would not, for the caller to keep. */
  function openShut(rows) {
    return rows.filter(function (r) {
      var back = setLockLevel(r.door, r.level) && (r.locked || turnLock(r.door, false));
      try { if (r.far && !r.latched) { mp.set(idOf(r.far), 'lockLatch', false); } }
      catch (e) { plog('could not take the latch off', r.far + ':', e); back = false; }
      return !back;
    });
  }

  /*
    A CLAIM THAT ENDS UNLOCKS ITS DOORS (the lapse, giving it up, an eviction
    and a character's release): its holder's locks go with the claim, those of
    its gates too.
  */
  function claimEnded(building) {
    [''].concat(doorsOf(building).map(lockAt)).filter(function (at, i, all) { return all.indexOf(at) === i; }).forEach(function (at) {
      if (!lockBuilding(building, false, at)) {
        plog('the doors of', lockName(building, at), 'could not all be unlocked as its claim ended');
      }
    });
    cleared().ended(building);
    hallMoved(building);
  }
  /* The building may be a group's hall, whose board stands there while it is (office.ts). */
  function hallMoved(building) { if (g.__thornswoodOffice) { g.__thornswoodOffice.hallMoved(building); } }

  /*
    Everything in this person's pack of one base with one exact name.

    A key IS its name. There is no register of keys and there is deliberately
    none: Patrick settled that a key can be given away, pickpocketed or taken out
    of an unlocked chest, and every one of those is the item moving with nobody
    telling the server. So the only honest question is what is in the pack now.
  */
  function holdsNamed(actorId, baseDesc, label) {
    var baseId = idOf(baseDesc);
    if (!baseId) { return false; }
    var inv = null;
    try { inv = mp.get(actorId, 'inventory'); } catch (e) { return false; }
    var entries = (inv && inv.entries) || [];
    for (var i = 0; i < entries.length; i++) {
      var e = entries[i];
      if (e && e.count > 0 && e.baseId === baseId && String(e.name || '') === label) {
        return true;
      }
    }
    return false;
  }

  /*
    WHAT A KEY, A MOLD AND A DEED CALL A BUILDING (#3899).

    A key IS its name (holdsNamed), so the name has to be one building and no
    other. The display name is not: BUILDING_NAME has 22 names that more than
    one building carries, six Halls of the Dead among them, so a key cut for
    one opened all six and a deed to one, presented at another's door, handed
    that other one over. Patrick, 27 Oct, answer A: the hold goes on the name,
    "Key to Hall of the Dead, Whiterun", and where name and hold still clash a
    short number goes after it, the way the master key carries one.

    LABEL_NO is those numbers. They are written down here rather than worked
    out from the order of the table, because a key already in a pack names a
    number and the door table is regenerated: a new building sorting in
    front of an old one would hand the old one's number, and so its keys, to
    the new one. So a number is never moved: a building that joins a clash
    gets the next number of its group, and one that leaves the table has its
    row taken out. game/tests/test-3899-key-labels.js fails the build whenever
    two buildings that can be held come out with the same label, and names
    them.
  */
  var LABEL_NO = {
    // Apocrypha
    '142f3:Dragonborn.esm': 1,
    '142f4:Dragonborn.esm': 2,
    '1ede2:Dragonborn.esm': 3,
    '3109d:Dragonborn.esm': 4,
    '3b065:Dragonborn.esm': 5,
    // Bloodskal Barrow, Raven Rock
    '1e8cc:Dragonborn.esm': 1,
    '24cad:Dragonborn.esm': 2,
    // Broken Tower Redoubt, Markarth
    '152af:Skyrim.esm': 1,
    '7284e:Skyrim.esm': 2,
    // Guard Barracks, Whiterun
    '36ed6:Skyrim.esm': 1,
    '580a2:Skyrim.esm': 2,
    // Miner's Barracks, Markarth
    '13979:Skyrim.esm': 1,
    '198df:Skyrim.esm': 2,
    // Palace of the Kings, Upstairs, Windhelm
    '97298:Skyrim.esm': 1,
    '97299:Skyrim.esm': 2,
    // Skuldafn Temple, Windhelm
    'a0877:Skyrim.esm': 1,
    'a73f4:Skyrim.esm': 2
  };

  /*
    A site issued after the set frozen at build-1.3.138 carries its code
    straight after its name (BUILDING_CODE, #8931): 591 of those sites are
    gates the plugins never named, so name, hold and number would not tell
    them apart. It sits where the builder used to write it into the name
    itself, so the labels of keys already cut are what they were.
  */
  /* A building for the Claims page: what it is called, its town, and its way in from the road, for the map. */
  function pageRow(building) {
    var name = nameOf(building), hold = holdOfBuilding(building);
    if (Object.prototype.hasOwnProperty.call(BUILDING_CODE, building)) { name += ', site ' + BUILDING_CODE[building]; }
    if (Object.prototype.hasOwnProperty.call(LABEL_NO, building)) { name += ', no. ' + LABEL_NO[building]; }
    return { name: name, where: HOLD_TOWN[hold] || '', at: spotOf(building, [0, 0, 0], name) };
  }
  /* A place as the map marks it, outdoors, or null when the server knows no way in to it. */
  function spotOf(cell, pos, title) {
    var map = g.__thornswoodMapLocation ? g.__thornswoodMapLocation(cell, pos) : null;
    return map && !map.interior ? { title: title, cell: map.world, pos: map.pos, map: map } : null;
  }

  /** The building as a key, a mold and a deed name it: unique, see above. */
  function placeOf(building) {
    var hold = holdOfBuilding(building);
    var place = shippedName(building);
    if (Object.prototype.hasOwnProperty.call(BUILDING_CODE, building)) { place += ', site ' + BUILDING_CODE[building]; }
    // The shipped town gate titles already name the town. Preserve the
    // wording on their keys when the hold table starts mapping them.
    var townGate = building === 'gate:whiterun-main' || building === 'gate:riften-main';
    if (!townGate && hold && Object.prototype.hasOwnProperty.call(HOLD_TOWN, hold)) { place += ', ' + HOLD_TOWN[hold]; }
    if (Object.prototype.hasOwnProperty.call(LABEL_NO, building)) { place += ', no. ' + LABEL_NO[building]; }
    return place;
  }

  /* Each time staff change the locks the keys cut before stop fitting: a key is its name, so the name carries which lock it is for. */
  function keyLabel(building) {
    var cut = Object.prototype.hasOwnProperty.call(lockCuts, building) ? lockCuts[building] : 0;
    return 'Key to ' + placeOf(building) + (cut ? ' (lock ' + (cut + 1) + ')' : '');
  }
  /*
    A MOLD CUTS KEYS ONLY FOR THE CLAIM IT WAS PRESSED FOR (#4837).

    Keys came off any mold whose name was the building's, so a mold kept
    after a lapse, an eviction or a hand over of the deed went on cutting
    keys to the next holder's house, and a fresh mold did not stop it. A
    mold's name is the only thing that is its own, so it carries a number,
    the way a master key does (#2254): each mold is pressed with the next
    number of a counter that only goes up (molds in property.json), and the
    claim names that number and the profile it was pressed for
    (claim.mold). A key comes off a mold only while its number is the
    claim's and that profile still holds the building. A claim that ends
    takes its mold record with it, a new holder's claim starts with none,
    and a new mold replaces the one before. Keys already cut still open, as
    designed.
  */
  function moldLabel(building, no) { return 'Key mold for ' + placeOf(building) + ' (mold ' + no + ')'; }

  /* The mold that cuts keys to this building now, or null. */
  function liveMold(building) {
    var held = holderOf(building);
    if (!held || !held.mold || !(held.mold.no > 0)) { return null; }
    if (held.mold.for !== held.by) { return null; }
    return held.mold;
  }

  /* The next mold for this building is pressed: it replaces the one before. */
  function pressedMold(building, no) {
    var held = holderOf(building);
    if (no > moldCut) { moldCut = no; }
    if (!held) { save(); return; }
    held.mold = { for: held.by, no: no };
    save();
  }
  // A transfer keeps the deed number. Lapse and eviction end its use. Old
  // unnumbered deeds still work for a claim issued before numbers were added.
  function deedLabel(building, deed) { return 'Deed to ' + placeOf(building) + (deed ? ' (deed ' + deed + ')' : ''); }

  function holdsKey(actorId, building) { return holdsNamed(actorId, KEY, keyLabel(building)); }
  function holdsMold(actorId, building) {
    var m = liveMold(building);
    return !!m && holdsNamed(actorId, MOLD, moldLabel(building, m.no));
  }
  function holdsDeed(actorId, building) {
    var held = holderOf(building);
    // A faction's base has no deed (#8110): it moves with the Leader role.
    return !!held && !held.faction && holdsNamed(actorId, DEED, deedLabel(building, held.deed));
  }

  /** A named item into the pack, never stacked. See giveDeed for why. */
  function giveNamed(actorId, baseDesc, label) {
    var baseId = idOf(baseDesc);
    if (!baseId) {
      plog('no', baseDesc, 'in this load order, so nothing was handed over');
      return false;
    }
    var inv = null;
    try { inv = mp.get(actorId, 'inventory'); } catch (e) { inv = null; }
    var entries = (inv && inv.entries) || [];
    entries.push({ baseId: baseId, count: 1, name: label });
    try {
      mp.set(actorId, 'inventory', { entries: entries });
    } catch (e) {
      plog('could not hand over', label + ':', e);
      return false;
    }
    return true;
  }

  // The blank and named mold may belong to different people. Every write
  // compares the actual inventory and receipt; a publication exception is
  // classified by readback, never assumed to mean the write was refused.
  function handMold(actorId, profileId, owner, building) {
    var no = moldCut + 1;
    var handed = handMoldNumbered(actorId, profileId, owner, building, no);
    // A mold that may be in a pack keeps its number, so no number is used twice.
    if (handed.ok || handed.uncertain) { pressedMold(building, no); }
    return handed;
  }

  function handMoldNumbered(actorId, profileId, owner, building, no) {
    var merchants = globalThis.__thornswoodMerchantTrade;
    var untouched = 'The mold could not be handed over. Your blank was not spent.';
    var unknown = 'The mold handover could not be confirmed. Ask staff to check it before trying again.';
    var self = actorId === owner.actorId;
    var methods = ['compareAndSetInventory', 'validateInventoryTransaction', 'getInventoryReceipt',
      'getSavedInventoryReceipt', 'getActorRuntimeIdentity'];
    var lease = self ? 'withQuestInventoryMutation' : 'withPairedInventoryMutation';
    if (!merchants || typeof merchants[lease] !== 'function' ||
        !methods.every(function (key) { return typeof mp[key] === 'function'; })) {
      return {ok:false,why:untouched};
    }
    function same(a, b) { return JSON.stringify(a) === JSON.stringify(b); }
    function identity(s) {
      return Number(mp.get(s.actor, 'profileId')) === s.profile &&
        mp.getActorRuntimeIdentity(s.actor) === s.runtime;
    }
    function read(actor) {
      var profile = Number(mp.get(actor, 'profileId')), runtime = mp.getActorRuntimeIdentity(actor);
      var desc = mp.getDescFromId(actor), receipt = mp.getInventoryReceipt(actor);
      var inventory = mp.get(actor, 'inventory');
      if (!Number.isSafeInteger(profile) || profile <= 0 || typeof runtime !== 'string' ||
          !/^[1-9][0-9]{0,19}$/.test(runtime) || typeof desc !== 'string' || !desc ||
          typeof receipt !== 'string' || mp.validateInventoryTransaction(inventory) !== true) {
        throw new Error('Mold inventory is unavailable');
      }
      var old = JSON.parse(receipt), sequence = old === null ? 1 : old.sequence + 1;
      if (old !== null && (!old || Object.keys(old).length !== 3 || old.actor !== desc ||
          old.profile !== profile || !Number.isSafeInteger(old.sequence) || old.sequence < 1) ||
          !Number.isSafeInteger(sequence)) { throw new Error('Mold receipt is unavailable'); }
      var s = {actor:actor,profile:profile,runtime:runtime,desc:desc,receipt:receipt,sequence:sequence,
        inventory:JSON.parse(JSON.stringify(inventory))};
      if (!identity(s)) { throw new Error('Mold actor changed'); }
      return s;
    }
    function matches(s) {
      return identity(s) && mp.getInventoryReceipt(s.actor) === s.receipt &&
        same(mp.get(s.actor, 'inventory'), s.inventory);
    }
    function replace(s, next, alive) {
      try {
        if (!alive() || !matches(s) || mp.validateInventoryTransaction(next) !== true) {
          return {state:'unknown'};
        }
        try {
          mp.compareAndSetInventory(s.actor, s.inventory, s.receipt, next, s.sequence, s.profile);
        } catch (e) {
          plog('mold inventory write needs readback for', s.actor.toString(16));
        }
        var committed = Object.assign({}, s, {inventory:next,sequence:s.sequence+1,
          receipt:JSON.stringify({actor:s.desc,profile:s.profile,sequence:s.sequence})});
        if (alive() && matches(committed)) { return {state:'committed',snapshot:committed}; }
        if (alive() && matches(s)) { return {state:'unchanged'}; }
      } catch (e) { /* Unknown writes are never replayed or compensated. */ }
      return {state:'unknown'};
    }
    try {
      var entered = false;
      function handover(human, alive, recipient) {
        entered = true;
        var source, target, debit, named;
        try {
          source = read(actorId);
          target = self ? source : read(owner.actorId);
          if (source.profile !== profileId || human.profileId !== source.profile || human.desc !== source.desc ||
              target.profile !== owner.profileId ||
              !self && (!recipient || recipient.profileId !== target.profile || recipient.desc !== target.desc ||
                !Number.isSafeInteger(source.sequence + 1)) ||
              mp.getSavedInventoryReceipt(actorId) !== source.receipt ||
              mp.getSavedInventoryReceipt(owner.actorId) !== target.receipt) {
            return {ok:false,why:untouched};
          }
          debit = blankMoldAfter(source.inventory);
          if (!debit) { return {ok:false,why:untouched}; }
          named = JSON.parse(JSON.stringify(self ? debit : target.inventory));
          named.entries.push({baseId:idOf(MOLD),count:1,name:moldLabel(building, no)});
          if (mp.validateInventoryTransaction(debit) !== true || mp.validateInventoryTransaction(named) !== true) {
            return {ok:false,why:untouched};
          }
        } catch (e) { return {ok:false,why:untouched}; }
        if (self) {
          var converted = replace(source, named, alive);
          return converted.state === 'committed' ? {ok:true} :
            {ok:false,why:converted.state === 'unchanged' ? untouched : unknown,
              uncertain:converted.state === 'unknown'};
        }
        var taken = replace(source, debit, alive);
        if (taken.state !== 'committed') {
          return {ok:false,why:taken.state === 'unchanged' ? untouched : unknown,
            uncertain:taken.state === 'unknown'};
        }
        var handed = replace(target, named, alive);
        if (handed.state === 'committed') { return {ok:true}; }
        if (handed.state !== 'unchanged') { return {ok:false,why:unknown,uncertain:true}; }
        var restored = replace(taken.snapshot, source.inventory, alive);
        return restored.state === 'committed' ?
          {ok:false,why:'The mold could not be handed over. Your blank is back in your pack.'} :
          {ok:false,why:'The mold was not delivered and the blank could not be returned. Ask staff to check it before trying again.',
            uncertain:restored.state === 'unknown'};
      }
      var result = self ? merchants.withQuestInventoryMutation(actorId, handover) :
        merchants.withPairedInventoryMutation(actorId, owner.actorId, handover);
      return entered ? result : {ok:false,why:untouched};
    } catch (e) { return {ok:false,why:unknown,uncertain:true}; }
  }

  /*
    May this person turn that building's lock: lock it, or unlock it for
    everybody (#9062). The holder may, and so does whoever carries its key.

    THE DEED IS NOT A KEY and that is deliberate. A deed in the pack is checked
    here as well, because somebody who has just stolen one and has not yet had
    the claim moved to them is holding the thing that says the place is theirs.
    A stolen key gets you in; a stolen deed gets you in and eventually gets you
    the house, and the second half of that is its own piece of work.

    A GUARD AT THEIR OWN JAIL (#5969). A guard of the hold turns the lock of
    its jail building and the buildings on the road in to it, so no claim
    shuts the hold's guards out of their cells (guardsPass).
  */
  function mayPass(actorId, profileId, building) {
    var held = holderOf(building);
    if (!held) { return false; }
    if (profileId && held.by === profileId) { return true; }
    // A faction's base lets its people in (#8110). See A FACTION'S BASE.
    if (held.faction && factionMember(profileId, held.faction)) { return true; }
    // The College's halls let its members in (#10546, college-office.ts).
    if (collegeOpens(profileId, building, held)) { return true; }
    if (guardsPass(profileId, building)) { return true; }
    if (holdsKey(actorId, building)) { return true; }
    if (holdsDeed(actorId, building)) { return true; }
    // A master key while the person it was cut for holds it (#2254).
    if (holdsMasterKey(actorId, building)) { return true; }
    return false;
  }

  /*
    Who may LOCK a held building: everybody who may unlock it except the
    guards of the jail road (#5969). A guard passes through a held building
    on the road to the jail and so unlocks it, for everyone, the way any
    unlocking is (#9062); a guard never shuts somebody's house. The holder,
    a key, the deed, a master key, the people of a faction's base and the
    College's members lock as they unlock.
  */
  function mayLock(actorId, profileId, building) {
    var held = holderOf(building);
    if (!held) { return false; }
    if (profileId && held.by === profileId) { return true; }
    // A faction's base is locked by its people as by its holder (#8110).
    if (held.faction && factionMember(profileId, held.faction)) { return true; }
    // And the College's halls by its members (#10546).
    if (collegeOpens(profileId, building, held)) { return true; }
    if (holdsKey(actorId, building)) { return true; }
    if (holdsDeed(actorId, building)) { return true; }
    if (holdsMasterKey(actorId, building)) { return true; }
    return false;
  }
  function collegeOpens(profileId, building, held) {
    var college = g.__thornswoodCollegeOffice;
    return !!college && college.opens(profileId, building, held.by);
  }

  /** Whether this person may turn the building's lock to on (lock) or off (unlock). */
  function mayTurn(actorId, profileId, building, on) {
    return on ? mayLock(actorId, profileId, building) : mayPass(actorId, profileId, building);
  }

  /*
    A door that is a way out of where it stands rather than a way in. See
    WAY_OUT: the inside half of a front door, a room's own doors, and the door
    up out of a cellar whose only road to open ground is through the house.
  */
  function wayOut(doorDesc) {
    return Object.prototype.hasOwnProperty.call(WAY_OUT, doorDesc);
  }

  /*
    The buildings this character holds, as their interior cells (#6883). A
    lapsed claim is gone from claims once holderOf has read it, so each is
    asked through holderOf.
  */
  function ownedBy(profileId) {
    var own = [];
    if (!profileId) { return own; }
    for (var h in claims) {
      if (!Object.prototype.hasOwnProperty.call(claims, h) || nobodysPlace(h)) { continue; }
      var held = holderOf(h);
      // A faction's base is its people's too (#8110). See A FACTION'S BASE.
      if (held && (held.by === profileId || (held.faction && factionMember(profileId, held.faction))) && idOf(h)) {
        // The rooms entered only from inside it are its holder's too. See WHOSE STORAGE A HOUSE'S IS.
        own.push(String(h));
        var ruled = cleared().placeOf(h);
        (ruled ? ruled.rooms : []).concat(roomsBehind(h)).forEach(function (room) {
          if (idOf(room) && own.indexOf(room) < 0) { own.push(room); }
        });
      }
    }
    return own;
  }

  /*
    Every door of a building, worked out once and kept.

    BUILDING_BY_DOOR is 4,891 rows and the question here is the other way round,
    so walking it per push would be 4,891 comparisons per person per change. It
    is turned round the first time it is asked for.
  */
  var doorIndex = null;
  function doorsOf(building) {
    if (building === 'testroom-house') {
      var door = roomDoorDesc();
      return door ? [door] : [];
    }
    if (!doorIndex) {
      doorIndex = {};
      for (var d in BUILDING_BY_DOOR) {
        if (!Object.prototype.hasOwnProperty.call(BUILDING_BY_DOOR, d)) { continue; }
        var b = buildingOf(d);
        if (!Object.prototype.hasOwnProperty.call(doorIndex, b)) { doorIndex[b] = []; }
        doorIndex[b].push(d);
      }
    }
    return Object.prototype.hasOwnProperty.call(doorIndex, building) ? doorIndex[building] : [];
  }

  /** Tell one person which buildings are theirs (#6883). */
  function push(actorId, profileId) {
    try {
      mp.set(actorId, OWN_PROPERTY, { at: Date.now(), own: ownedBy(profileId) });
    } catch (e) {
      plog('could not tell', actorId.toString(16), 'which buildings are theirs:', e);
    }
  }

  /*
    Tell everybody which buildings are theirs, on a change to the claims
    rather than on a tick: a claim changes a handful of times a day and
    there is nothing to poll for.
  */
  function pushAll() {
    var online = [];
    try { online = mp.get(0, 'onlinePlayers') || []; } catch (e) { return; }
    for (var i = 0; i < online.length; i++) {
      var id = online[i];
      var pid = 0;
      try { pid = Number(mp.get(id, 'profileId')) || 0; } catch (e) { pid = 0; }
      push(id, pid);
    }
  }

  /*
    The lock key at a building's door: lock it or unlock it, for everybody
    (#9062). Whoever may unlock it (mayPass) unlocks it, and the same less
    the jail road's guards (mayLock) lock it. Anybody else inside
    goes out through its latch and leaves it locked (HOW A LOCK WORKS HERE).

    SAID IN THE CHAT, OR SEEN AT THE DOOR. A turned lock is not said in the
    chat, to whoever turned it or to the people near it: the door shows it
    (Patrick, 28 Dec 2026: "you can see with your eyes that it is locked or
    unlocked"). The same goes for a cell, claimed storage and a coffer. What
    the world does not show is still said: why a lock was not turned. #2256's
    lines to the people near the door went with it.
  */
  function setLock(actorId, profileId, toProfile, on) {
    var building = keyBuilding(here(actorId));
    if (!building) {
      toProfile(profileId, 'Open the door of the building you mean first.');
      return true;
    }
    // The lock of the door they stand at: the building's, or one gate's.
    var at = lockAt(doorAt(actorId)), name = lockName(building, at);
    var held = holderOf(building);
    if (!held) {
      toProfile(profileId, 'Nobody holds ' + nameOf(building) + ', so there is nothing to ' +
                           (on ? 'lock' : 'unlock') + '. It can be claimed at its door for nothing.');
      return true;
    }
    if (!mayTurn(actorId, profileId, building, on)) {
      toProfile(profileId, name + ' is held by ' + held.name +
                           '. Its lock is turned by its holder, or with its key or deed.');
      return true;
    }
    // Every door of it a way through (WAY_OUT): it has no lock to turn.
    if (!waysIn(building, at).length && !isCopyBase(building)) {
      toProfile(profileId, nameOf(building) + ' has no door of its own to lock: every door of it is a way through.');
      return true;
    }
    if (buildingLocked(building, at) === !!on) {
      toProfile(profileId, name + ' is already ' + (on ? 'locked' : 'unlocked') + '.');
      return true;
    }
    if (!lockBuilding(building, on, at)) {
      // Said as it is, not turned back: the log names each door that refused.
      plog(name, 'did not', on ? 'lock' : 'unlock', 'on every door for', personName(actorId),
           '(profile ' + profileId + ')');
      toProfile(profileId, 'The lock of ' + name + ' did not turn on every door. Ask staff to check it.');
      doorLine(actorId, profileId);
      return true;
    }
    plog(name, on ? 'locked' : 'unlocked', 'by',
         personName(actorId), '(profile ' + profileId + '), held by', held.name);
    doorLine(actorId, profileId);
    return true;
  }

  /*
    A KEY MOLD, AND THE BALANCE PATRICK ASKED FOR.

    His words: "I don't want people to make new molds when somone is offline but
    don't wan to be unrealistic so help me implement that sytem plus find a
    balance."

    THE BALANCE: the mold is made at the door, by a smith, and the person who
    holds the place has to be STANDING THERE. That is what stops a mold being cut
    while somebody is offline, and it is not a rule anybody has to remember,
    because it is just the locksmith wanting the householder present.

    AND THE MOLD GOES TO THE HOLDER, not to the smith. "you have a smith make you
    a key mold for your door" is his sentence and the mold is yours. It matters
    for more than tidiness: a smith who kept the mold could cut himself a key to
    that house for ever afterwards, and nobody would know. The holder keeps it
    and brings it back when they want another key cut, which is two people
    trading and needs nothing built.
  */
  function mold(actorId, profileId, toProfile) {
    var building = here(actorId);
    if (!building) {
      toProfile(profileId, 'Open the door you mean first.');
      return true;
    }
    if (!isSmith(actorId)) {
      toProfile(profileId, 'A key mold is a smith\'s work. Find one and bring them here.');
      return true;
    }
    var held = holderOf(building);
    if (!held) {
      toProfile(profileId, 'Nobody holds ' + nameOf(building) + ', so there is no lock to ' +
                           'cut a mold for. It can be claimed for nothing.');
      return true;
    }
    var owner = holderNearby(actorId, building, held);
    if (!owner) {
      toProfile(profileId, 'Whoever holds ' + nameOf(building) + ' has to be standing here ' +
                           'for this. A locksmith does not cut a mold for a door on somebody ' +
                           'else\'s say so.');
      return true;
    }
    if (holdsMold(owner.actorId, building)) {
      toProfile(profileId, 'There is already a mold for ' + nameOf(building) + ' and it is ' +
                           'in their hands. Cut the key from that.');
      return true;
    }
    /*
      THE BLANK IS SPENT HERE, AND IT IS WHAT MAKES THE CHAIN MAKE SENSE.

      Patrick, 23 September: "Wait how tf does someone use a mold if you can't
      make a key to own the building make this shit make sense make a fucking
      mold item craftable dude this would solve alot", and then the whole
      shape of it: "you make a mold, mold gets used on door to assign mold to
      the door, than key uses that mold during crafting to make a key to
      specifically that house and it can be reused".

      Until now this conjured a mold out of nothing, which is why the chain
      could never start: the only mold in the world came from the ceremony, so
      the ceremony had to happen before the object existed.

      A smith forges a blank at a forge now, out of one iron ingot, and this
      is the stamping: the blank comes out of the smith's pack and a mold for
      this door goes into the holder's. That is the same trade it always was,
      with the smith supplying the metal, which is the part that was missing.
    */
    /*
      UNTIL THE PLUGIN REACHES EVERYBODY, THE DOOR STILL MAKES THE MOLD.

      The blank is a record in Thornswood-Content.esp, and that file reaches
      clients only through the Nexus collection: it is listed in
      Profile\OwnGame\files.txt, so Publish-Update never puts it in a pack.
      And the launcher compares every plugin's name and size with the server's
      and refuses Play on any difference, so the new plugin cannot go on a
      server before it is on the collection without locking out everybody who
      has the old one.

      So there is a stretch, of unknown length, where this gamemode is running
      against a plugin with no blank mold in it. Demanding a blank there would
      refuse every /mold in the world, because nobody could make one. While the
      record is absent the door conjures the mold exactly as it did before; the
      day the plugin carries it, the blank is spent. Nothing has to be switched
      over by hand, which is the point: the switch is the plugin.
    */
    if (blankMoldsExist()) {
      if (!carriesBlankMold(actorId)) {
        toProfile(profileId, 'You are carrying no blank key mold. Forge one at a forge, one iron ' +
                             'ingot, then bring it back to this door.');
        return true;
      }
      var stamped = handMold(actorId, profileId, owner, building);
      if (!stamped.ok) {
        toProfile(profileId, stamped.why || 'The mold could not be handed over. Your blank was not spent.');
        return true;
      }
    } else if (giveNamed(owner.actorId, MOLD, moldLabel(building, moldCut + 1))) {
      pressedMold(building, moldCut + 1);
    } else {
      toProfile(profileId, 'The mold could not be handed over. Tell staff with /helpme.');
      return true;
    }
    plog('a mold for', nameOf(building), 'was cut for', held.name);
    toProfile(profileId, 'You cut a mold for ' + placeOf(building) + ' and hand it to ' +
                         held.name + '. Keys come off the mold at a forge.');
    if (owner.profileId !== profileId) {
      toProfile(owner.profileId, 'The mold for ' + placeOf(building) + ' is yours. Bring it to ' +
                                 'a smith at a forge for as many keys as you want.');
    }
    return true;
  }

  /*
    A BLANK PRESSED INTO THE LOCK, ON A KEY, AT THE DOOR ITSELF.

    Patrick, 24 September, in order: "you should press e on a un molded door
    to fill the mold", then "not type" /mold, then "actually can we make it a
    different key that is unused in tis scenario and include a prompt when
    loooking at a door to press that key to set a mold". So the plugin draws a
    line while somebody carrying a Key Mold looks at a door, and the mold key
    (U unless it was rebound) sends /moldhere and that door's form id in hex.

    THE CLIENT'S WORD ABOUT WHICH DOOR IS A HINT. Anybody can type /moldhere
    with any number after it. So the number has to be a door of a building
    this block knows, and the person has to be standing at that very door by
    the server's own reckoning of where the two of them are, in the same cell
    or world. The prompt and the key are conveniences; this is the gate.

    MOLD_REACH IS 400 UNITS. Skyrim's default reach for pressing something is
    180 (fActivatePickLength), measured from the camera, which in third person
    sits behind the character; a door's position is its own origin, which on
    a wide or double door is off to one side; and the position the server holds
    is a moment behind the client's. 400 covers all three and is still under
    six metres at the seventy units to a metre the party strip uses, which is
    standing at the door and not across the street from it. It is also the
    number the plugin's door rescue uses for "still within reach of the door".

    THE RULES ARE /mold's, LESS THE SMITH. The blank has to exist in this
    build and be in the pack, the building has to be held, its holder has to
    be the one pressing or be standing there, which is Patrick's own balance
    for molds, "I don't want people to make new molds when somone is
    offline", and there must not already be a mold for it in either pack.
    Pressing is not a smith's work: the smith's part is forging the blank and
    cutting the keys. The typed /mold stays exactly as it was.
  */
  var MOLD_REACH = 400;

  /** Is there a BLANK mold in this pack: a Key Mold with no name on it. */
  function carriesBlankMold(actorId) {
    var baseId = idOf(MOLD);
    if (!baseId) { return false; }
    var inv = null;
    try { inv = mp.get(actorId, 'inventory'); } catch (e) { return false; }
    var entries = (inv && inv.entries) || [];
    for (var i = 0; i < entries.length; i++) {
      var e = entries[i];
      if (e && e.count > 0 && e.baseId === baseId && !e.name) { return true; }
    }
    return false;
  }

  /*
    How far this person stands from a placed reference, or -1 when the server
    cannot say: either position unreadable, or the two in different cells or
    worlds, where one position means nothing against the other.
  */
  function distanceTo(actorId, refrId) {
    var mine = '', its = '', a = null, b = null;
    try {
      mine = String(mp.get(actorId, 'worldOrCellDesc') || '');
      its = String(mp.get(refrId, 'worldOrCellDesc') || '');
      a = mp.get(actorId, 'pos');
      b = mp.get(refrId, 'pos');
    } catch (e) { return -1; }
    if (!mine || mine !== its || !a || !b) { return -1; }
    var dx = a[0] - b[0], dy = a[1] - b[1], dz = a[2] - b[2];
    return Math.sqrt(dx * dx + dy * dy + dz * dz);
  }

  function moldHere(parts, actorId, profileId, toProfile) {
    // A form id in hex and nothing else, the way the plugin writes it.
    var raw = String((parts && parts[1]) || '');
    var refrId = /^[0-9a-f]{1,8}$/i.test(raw) ? parseInt(raw, 16) : 0;
    var desc = '';
    if (refrId) {
      try { desc = String(mp.getDescFromId(refrId) || ''); } catch (e) { desc = ''; }
    }
    var building = desc ? buildingOf(desc) : null;
    if (!building) {
      toProfile(profileId, 'That door does not belong to a building anybody can hold, so ' +
                           'there is no lock on it to take a mold of.');
      return true;
    }
    var far = distanceTo(actorId, refrId);
    if (far < 0 || far > MOLD_REACH) {
      toProfile(profileId, 'You are too far from the door of ' + nameOf(building) + '. Stand ' +
                           'at it, look at it and press the key again.');
      return true;
    }
    if (!blankMoldsExist()) {
      toProfile(profileId, 'There are no blank key molds on this server yet, so there is ' +
                           'nothing to press into the lock.');
      return true;
    }
    if (!carriesBlankMold(actorId)) {
      toProfile(profileId, 'You are carrying no blank key mold. A smith forges one at a forge ' +
                           'out of one iron ingot.');
      return true;
    }
    var held = holderOf(building);
    if (!held) {
      toProfile(profileId, 'Nobody holds ' + nameOf(building) + ', so there is no lock to take ' +
                           'a mold of. It can be claimed for nothing.');
      return true;
    }
    var owner = holderNearby(actorId, building, held);
    if (!owner) {
      toProfile(profileId, 'Whoever holds ' + nameOf(building) + ' has to be here for its lock ' +
                           'to be taken. A mold is not pressed on somebody else\'s say so.');
      return true;
    }
    if (holdsMold(owner.actorId, building) || holdsMold(actorId, building)) {
      toProfile(profileId, 'There is already a mold for ' + nameOf(building) + '. Cut the keys ' +
                           'from that one.');
      return true;
    }
    var stamped = handMold(actorId, profileId, owner, building);
    if (!stamped.ok) {
      toProfile(profileId, stamped.why || 'The mold could not be handed over. Your blank was not spent.');
      return true;
    }
    plog('a mold for', nameOf(building), 'was pressed at the door for', held.name);
    var yours = owner.actorId === actorId;
    toProfile(profileId, 'You press the blank into the lock of ' + placeOf(building) + '. It is ' +
                         'the mold for it now' + (yours ? ' and it is in your pack' :
                         ', and it goes to the holder standing with you') +
                         '. Keys come off it at a forge, as many as you want.');
    if (!yours && owner.profileId && owner.profileId !== profileId) {
      toProfile(owner.profileId, 'The mold for ' + placeOf(building) + ' is yours. Bring it to ' +
                                 'a smith at a forge for as many keys as you want.');
    }
    return true;
  }

  /*
    A key off the mold, at a forge, by a smith.

    Whoever is holding the mold is who the key is for, which is the same shape as
    the mold itself: the smith does the work and the other person walks away with
    the thing. A smith cutting a key for their own house holds both and it lands
    in their own pack, which is the same rule and not a special case.
  */
  /** Every building this profile holds, in the order the claims were made. */
  function heldBy(profileId) {
    var mine = [];
    if (!profileId) { return mine; }
    for (var b in claims) {
      if (!Object.prototype.hasOwnProperty.call(claims, b)) { continue; }
      if (claims[b] && claims[b].by === profileId) { mine.push(b); }
    }
    return mine;
  }

  function cutKey(actorId, profileId, toProfile, parts) {
    // The mold key at a forge asks for the master key instead (#2254).
    if (parts && String(parts[2] || '') === 'master') {
      return cutMasterKey(actorId, profileId, toProfile, parts);
    }
    if (!isSmith(actorId)) {
      toProfile(profileId, 'Cutting a key is a smith\'s work. Hand the mold to a smith.');
      return true;
    }
    var forge = forgeHere(parts, actorId);
    if (!forge) {
      toProfile(profileId, 'Stand at a forge and look at it, then press the key the line ' +
                           'under the crosshair names.');
      return true;
    }
    // Too sick, too hurt or too tired to cut it: the gate every way of making
    // something asks (unfitToMake, #1733), at this forge.
    var unfit = unfitToMake(actorId, forge);
    if (unfit) {
      toProfile(profileId, unfit);
      return true;
    }
    // And a smith's work wants a smith's hammer, worn once the key is cut (#3162).
    var noHammer = toolGate(actorId, 'smith');
    if (noHammer) {
      toProfile(profileId, noHammer);
      return true;
    }
    var building = moldInHand(actorId);
    /*
      YOUR OWN DOOR NEEDS NO MOLD, AND WITHOUT THIS NOBODY COULD MAKE A KEY.

      Patrick, 23 September: "Smith's are supposed to be able to make a key",
      and before that, "A smith can't craft a key it seems so I can't test the
      property system line properly", and then plainly: "I littarrly said you
      can't make a fucking key but you're supposed to be able too".

      He was right and the shape of the rule was the reason. Every key in the
      game came off a mold; a mold is only cut at the door of a building
      somebody already holds, with that holder standing there. So a smith
      alone, holding their own house, had no way to a key at all, and neither
      did anybody else: the ceremony needed two people before it would produce
      the first one.

      THIS DOES NOT SPEND THE BALANCE HE ASKED FOR. His words when the mold
      was designed: "I don't want people to make new molds when somone is
      offline". The mold exists to stop a smith cutting keys to OTHER people's
      houses behind their backs, and that is untouched: a mold is still the
      only way to a key for a door you do not hold. A holder cutting a key to
      their own door is not somebody being robbed while they are offline. They
      are standing at the forge, and they can already walk through that door
      without any key at all.

      WHICH DOOR, when they hold more than one: the one they last opened, if
      it is theirs, because standing at a door is the plainest way to say
      which you mean. Failing that, one held building is unambiguous. More
      than one and nothing to choose between them is the only case that still
      asks for the mold, and it names them rather than refusing blankly.
    */
    if (!building) {
      var mine = heldBy(profileId);
      var at = here(actorId);
      if (at && mine.indexOf(at) !== -1) {
        building = at;
      } else if (mine.length === 1) {
        building = mine[0];
      } else if (mine.length > 1) {
        var names = [];
        for (var i = 0; i < mine.length; i++) { names.push(placeOf(mine[i])); }
        toProfile(profileId, 'You hold ' + names.join(', ') + '. A key comes off the mold of ' +
                             'the one you mean, so press a blank key mold into its door first.');
        return true;
      }
    }
    if (!building && carriesEndedMold(actorId)) {
      toProfile(profileId, 'That mold was pressed for a claim that has ended or been replaced, ' +
                           'so it cuts no keys. A new mold is pressed into the door with ' +
                           'whoever holds the place standing there.');
      return true;
    }
    if (!building) {
      toProfile(profileId, 'A key comes off a key mold that has been pressed into a door, and ' +
                           'you are carrying none. Press a blank one into the lock you mean, ' +
                           'with whoever holds the place standing there.');
      return true;
    }
    /*
      ONE IRON INGOT, THE KEY'S PRICE AT THE FORGE (#1637). The Key in the
      forge's own list costs one (docs/systems/lists/smith-edgewright.md), and
      the lock key at a forge is the same cut, so it costs the same. A key out
      of nothing beside a row that charges an ingot would make that row one
      nobody uses. Asked on #1637. Taken before the key is handed over and put
      back if it cannot be, so nobody pays for a key they did not get.
    */
    if (!takeItem(actorId, KEY_INGOT, 1)) {
      toProfile(profileId, 'A key is cut from one iron ingot, and you are carrying none.');
      return true;
    }
    if (!giveNamed(actorId, KEY, keyLabel(building))) {
      addItem(actorId, KEY_INGOT, 1);
      toProfile(profileId, 'The key could not be handed over. Tell staff with /helpme.');
      return true;
    }
    plog('a key to', nameOf(building), 'was cut');
    toProfile(profileId, 'You cut a key to ' + placeOf(building) + '. It opens the door for ' +
                         'whoever is carrying it, so hand it over yourself.');
    var wornHammer = wearTool(actorId, 'smith');
    if (wornHammer) { toProfile(profileId, wornHammer); }
    return true;
  }

  /*
    MASTER KEYS (#2254).

    Patrick, 12 Oct 2026, on #2254: a "Master key to" one building, handed
    with the deed when the building is claimed, which opens it and turns its
    lock, works only while the person it was cut for holds the building, and
    is re-cut from the mold for 2 iron ingots, the new one replacing the old.

    What it is for: the deed is the title and the one thing a thief can take
    the house with, so it can sit in a chest. The master key does the daily
    work of the deed without being it: whoever carries it, the holder or a
    partner they hand it to, gets through the locked door and turns the lock.
    An ordinary key still only opens.

    WHY A NUMBER IS ON IT. A key here is its name, because the name is the one
    thing the fork keeps per item in a pack (Inventory::Entry's name; nothing
    else on an entry is ours to write). A master key has to stop working twice
    over: when the holding changes hands, and when a new one is cut for a lost
    one. Both mean the server has to tell the master key in the pack from an
    older one with the same building on it, and the only place that can be
    told is the name. So each one is cut with the next number of a counter
    that only ever goes up and is kept in the register (masters in
    property.json): "Master key to Breezehome, no. 12". The claim names the
    number and the profile it was cut for (claim.master), and a master key
    opens only while its name is that number and that profile still holds
    the building. A lapse or an eviction drops the claim, and a deed
    presented at the door writes a new one, so the old number names nothing.
    The counter never goes back, so a number is never handed out twice, and
    a key from a lapsed holding cannot match the next holder's.

    THE RECORD is ThornswoodMiscMasterKey in Thornswood-Content.esp (scripts/
    mods/Add-ContentRecords.py), a MISC on the key's mesh, with no recipe. The
    gamemode and the plugin reach the server by different roads, so until the
    server's plugin carries the record (mastersExist) none is handed or cut,
    and everything else about property is as it was.
  */
  var MASTER_KEY = '154e0:Thornswood-Content.esp';
  var MASTER_INGOTS = 2;   // Patrick, #2254: re-cut from the mold for 2 iron ingots

  function masterLabel(building, no) { return 'Master key to ' + shippedName(building) + ', no. ' + no; }

  /* Is the master key's record in the plugins this server loaded. See blankMoldsExist. */
  var mastersKnown = false;
  function mastersExist() {
    if (mastersKnown) { return true; }
    var id = idOf(MASTER_KEY);
    if (!id) { return false; }
    var found = null;
    try { found = mp.lookupEspmRecordById(id); } catch (e) { found = null; }
    if (found && found.record) { mastersKnown = true; }
    return mastersKnown;
  }

  /* The building's master key, while the person it was cut for holds it, or null. */
  function liveMaster(building) {
    var held = holderOf(building);
    if (!held || !held.master || !(held.master.no > 0)) { return null; }
    if (held.master.for !== held.by) { return null; }
    return held.master;
  }

  /* Does this person carry that building's master key, the one that works. */
  function holdsMasterKey(actorId, building) {
    var m = liveMaster(building);
    return !!m && holdsNamed(actorId, MASTER_KEY, masterLabel(building, m.no));
  }

  /* Every building whose working master key is in this pack, for the K panel. */
  function masterKeysOf(actorId) {
    var out = [];
    var baseId = idOf(MASTER_KEY);
    if (!baseId) { return out; }
    var inv = null;
    try { inv = mp.get(actorId, 'inventory'); } catch (e) { return out; }
    var entries = (inv && inv.entries) || [];
    for (var b in claims) {
      if (!Object.prototype.hasOwnProperty.call(claims, b)) { continue; }
      var m = liveMaster(b);
      if (!m) { continue; }
      var want = masterLabel(b, m.no);
      for (var i = 0; i < entries.length; i++) {
        var e = entries[i];
        if (e && e.count > 0 && e.baseId === baseId && String(e.name || '') === want) { out.push(b); break; }
      }
    }
    return out;
  }

  /*
    Cut a master key for the holding and put it in toActorId's pack: the
    next number, and the claim names it, so any master key cut before stops
    opening anything. Answers the number, or 0 when none was cut: the record
    is not on this server, or the pack could not take it, and then the claim
    and the counter are left as they were, so the old one still works.
  */
  function issueMaster(toActorId, building, held) {
    if (!held || !mastersExist()) { return 0; }
    var no = masterCut + 1;
    if (!giveNamed(toActorId, MASTER_KEY, masterLabel(building, no))) { return 0; }
    masterCut = no;
    held.master = { for: held.by, no: no };
    save();
    pushAll();
    return no;
  }

  function masterHandedLine(building) {
    return 'Its master key is in your pack: it opens ' + nameOf(building) + ' and turns its lock ' +
           'for whoever carries it, for as long as you hold the place.';
  }

  /* The holder themselves, standing here: not a deed carrier. See holderNearby. */
  function holderHere(actorId, held) {
    var near = [];
    try {
      var cell = String(mp.get(actorId, 'worldOrCellDesc') || '');
      var pos = mp.get(actorId, 'pos');
      if (cell && pos) { near = mp.getNeighborsByPosition(cell, pos) || []; }
    } catch (e) { near = []; }
    var online = [];
    try { online = mp.get(0, 'onlinePlayers') || []; } catch (e) { online = []; }
    var all = [actorId];
    for (var n = 0; n < near.length; n++) {
      if (near[n] !== actorId && online.indexOf(near[n]) !== -1) { all.push(near[n]); }
    }
    for (var i = 0; i < all.length; i++) {
      var pid = 0;
      try { pid = Number(mp.get(all[i], 'profileId')) || 0; } catch (e) { pid = 0; }
      if (pid && pid === held.by) { return { actorId: all[i], profileId: pid }; }
    }
    return null;
  }

  /*
    A MASTER KEY CUT AGAIN, at a forge, by a smith, from the building's mold,
    with the holder standing there, for two iron ingots (#2254). The mold key
    at a forge sends it (/key, the forge's id, and master), beside the lock
    key's ordinary key; nobody types it. The smith pays the ingots, as for a
    key, and the master key goes to the holder, because it is cut for them,
    the way a mold goes to the holder and not to the smith. The holder has to
    be there for the same reason a mold needs them: nothing is cut for a
    house while its holder is offline. The new one replaces the old.
  */
  function cutMasterKey(actorId, profileId, toProfile, parts) {
    if (!isSmith(actorId)) {
      toProfile(profileId, 'Cutting a master key is a smith\'s work. Hand the mold to a smith.');
      return true;
    }
    var forge = forgeHere(parts, actorId);
    if (!forge) {
      toProfile(profileId, 'Stand at a forge and look at it, then press the key the line ' +
                           'under the crosshair names.');
      return true;
    }
    var unfit = unfitToMake(actorId, forge);
    if (unfit) {
      toProfile(profileId, unfit);
      return true;
    }
    var noHammer = toolGate(actorId, 'smith');
    if (noHammer) {
      toProfile(profileId, noHammer);
      return true;
    }
    if (!mastersExist()) {
      toProfile(profileId, 'There are no master keys on this server yet, so there is none to cut.');
      return true;
    }
    var building = moldInHand(actorId);
    if (!building) {
      toProfile(profileId, 'A master key comes off the key mold of the place it opens, and you ' +
                           'are carrying none.');
      return true;
    }
    var held = holderOf(building);
    if (!held) {
      toProfile(profileId, 'Nobody holds ' + nameOf(building) + ', so there is nobody to cut its ' +
                           'master key for. It can be claimed for nothing.');
      return true;
    }
    var owner = holderHere(actorId, held);
    if (!owner) {
      toProfile(profileId, held.name + ' holds ' + nameOf(building) + ' and has to be standing ' +
                           'here. A master key is cut for the holder, with the holder there.');
      return true;
    }
    if (!takeItem(actorId, KEY_INGOT, MASTER_INGOTS)) {
      toProfile(profileId, 'A master key is cut from ' + MASTER_INGOTS + ' iron ingots, and you are ' +
                           'carrying fewer.');
      return true;
    }
    var had = !!(held.master && held.master.for === held.by);
    var no = issueMaster(owner.actorId, building, held);
    if (!no) {
      addItem(actorId, KEY_INGOT, MASTER_INGOTS);
      toProfile(profileId, 'The master key could not be handed over. Tell staff with /helpme.');
      return true;
    }
    plog('master key no.', no, 'to', nameOf(building), 'was cut at a forge for', held.name);
    var mine = owner.actorId === actorId;
    toProfile(profileId, 'You cut a master key to ' + nameOf(building) +
                         (mine ? ' and it is in your pack.' : ' and hand it to ' + held.name + '.') +
                         (had ? ' The master key cut before it no longer opens anything.' : ''));
    var wornHammer = wearTool(actorId, 'smith');
    if (wornHammer) { toProfile(profileId, wornHammer); }
    if (!mine && owner.profileId !== profileId) {
      toProfile(owner.profileId, 'The new master key to ' + nameOf(building) + ' is in your pack.' +
                                 (had ? ' The one cut before it no longer opens anything.' : ''));
    }
    return true;
  }

  /*
    Is the blank key mold's recipe in the plugins this server loaded.

    Asked of the engine rather than assumed from the gamemode, because the
    gamemode and the plugin ship by different roads: this file goes up with
    Deploy-DevGamemode, the plugin only with -LoadOrder and only once the Nexus
    collection carries it. mp.getIdFromDesc is arithmetic on the load order and
    answers a number for a record that is not there, so the lookup is what
    says whether it exists.

    Remembered once it is true. A plugin does not lose a record while the
    server is running, and asking the engine on every /mold is not free.
  */
  var BLANK_MOLD_RECIPE = '15496:Thornswood-Content.esp';
  var blankMoldsKnown = false;
  function blankMoldsExist() {
    if (blankMoldsKnown) { return true; }
    var id = idOf(BLANK_MOLD_RECIPE);
    if (!id) { return false; }
    var found = null;
    try { found = mp.lookupEspmRecordById(id); } catch (e) { found = null; }
    if (found && found.record) { blankMoldsKnown = true; }
    return blankMoldsKnown;
  }

  /*
    Take one BLANK mold out of this pack. A blank is a mold with no name on it:
    a stamped one says which door it is for and is somebody's property, so this
    steps over those and never spends one.

    Answers whether it found one.
  */
  function takeBlankMold(actorId) {
    var baseId = idOf(MOLD);
    if (!baseId) { return false; }
    var inv = null;
    try { inv = mp.get(actorId, 'inventory'); } catch (e) { return false; }
    var next = blankMoldAfter(inv);
    if (!next) { return false; }
    try { mp.set(actorId, 'inventory', next); } catch (e2) { return false; }
    return true;
  }

  /** A replacement which spends one blank, retaining every other entry. */
  function blankMoldAfter(inv) {
    var baseId = idOf(MOLD);
    if (!baseId || !inv || !Array.isArray(inv.entries)) { return null; }
    var next = JSON.parse(JSON.stringify(inv)), entries = next.entries;
    for (var i = 0; i < entries.length; i++) {
      var e = entries[i];
      if (!e || !(e.count > 0) || e.baseId !== baseId) { continue; }
      if (e.name) { continue; }
      if (e.count > 1) { e.count = e.count - 1; }
      else { entries.splice(i, 1); }
      return next;
    }
    return null;
  }

  /**
    The building whose live mold is in this pack, or null. One at a time is
    enough. Only a mold the building's claim names now counts (#4837).
  */
  function moldInHand(actorId) {
    var baseId = idOf(MOLD);
    if (!baseId) { return null; }
    var inv = null;
    try { inv = mp.get(actorId, 'inventory'); } catch (e) { return null; }
    var entries = (inv && inv.entries) || [];
    var live = {};
    for (var b in claims) {
      if (!Object.prototype.hasOwnProperty.call(claims, b)) { continue; }
      var m = liveMold(b);
      if (m) { live[moldLabel(b, m.no)] = b; }
    }
    for (var i = 0; i < entries.length; i++) {
      var e = entries[i];
      if (!e || !(e.count > 0) || e.baseId !== baseId) { continue; }
      var label = String(e.name || '');
      if (Object.prototype.hasOwnProperty.call(live, label)) { return live[label]; }
    }
    return null;
  }

  /** Does this pack carry a pressed mold that cuts nothing now (#4837). */
  function carriesEndedMold(actorId) {
    var baseId = idOf(MOLD);
    if (!baseId) { return false; }
    var inv = null;
    try { inv = mp.get(actorId, 'inventory'); } catch (e) { return false; }
    var entries = (inv && inv.entries) || [];
    for (var i = 0; i < entries.length; i++) {
      var e = entries[i];
      if (e && e.count > 0 && e.baseId === baseId && e.name) { return true; }
    }
    return false;
  }

  /** Is this a smith. Both halves, because both of them work a forge. */
  function isSmith(actorId) {
    var C = g.__thornswoodCharacter;
    if (!C || !C.stateOf) { return true; }
    try {
      var s = C.stateOf(actorId);
      return !!s && String(s.prof || '').toLowerCase() === 'smith';
    } catch (e) {
      return true;
    }
  }

  /*
    THE FORGE UNDER THE CROSSHAIR (#1637). At a forge, with a key mold that
    has been pressed into a door in the pack, the lock key sends /key and the
    forge's form id in hex, the way the mold key sends a door's. The id is a
    hint and this is the gate: a forge the bench table knows, and the person
    standing at it by the server's own reckoning, MOLD_REACH, for the reasons
    given over it. With no id, the forge they last pressed, as before.
    Answers that forge's reference, or 0: the craft gate reads which bench
    it is (unfitToMake, #1733).
  */
  var KEY_INGOT = '5ace4:Skyrim.esm';   // Iron Ingot, the Key's input at a forge

  function forgeHere(parts, actorId) {
    var raw = String((parts && parts[1]) || '');
    if (!raw) { return atForge(actorId); }
    if (!/^[0-9a-f]{1,8}$/i.test(raw)) { return 0; }
    var refrId = parseInt(raw, 16);
    var base = '';
    try { base = String(mp.get(refrId, 'baseDesc') || ''); } catch (e) { return 0; }
    if (!Object.prototype.hasOwnProperty.call(BENCH_BY_BASE, base) ||
        BENCH_BY_BASE[base] !== FORGE) { return 0; }
    var far = distanceTo(actorId, refrId);
    return (far >= 0 && far <= MOLD_REACH) ? refrId : 0;
  }

  /** The forge they just pressed, or 0. The bench tables already know which is one. */
  function atForge(actorId) {
    var v = null;
    try { v = mp.get(actorId, DOOR_PROPERTY); } catch (e) { v = null; }
    // The forge is remembered the same way a door is; see touchedBench.
    var w = null;
    try { w = mp.get(actorId, BENCH_PROPERTY); } catch (e) { w = null; }
    if (!w || typeof w !== 'object') { return 0; }
    if ((Date.now() - (Number(w.at) || 0)) > DOOR_MEMORY_MS) { return 0; }
    return String(w.bench || '') === FORGE ? (w.ref ? (idOf(String(w.ref)) >>> 0) : 0) : 0;
  }

  /** The bench they just pressed, which and what kind, written down the way a door is. */
  function touchedBench(actorId, baseDesc, refrId) {
    if (!Object.prototype.hasOwnProperty.call(BENCH_BY_BASE, baseDesc)) { return; }
    try {
      // The bench by its plugin, never the raw id (#6245).
      mp.set(actorId, BENCH_PROPERTY, { bench: BENCH_BY_BASE[baseDesc], ref: descOfForm(refrId), at: Date.now() });
    } catch (e) { }
    nameBenchStock(actorId, Number(refrId) || 0);
  }

  /*
    THE OWNER'S CHESTS FEED THE BENCH (#3159). Patrick, 22 Oct: a bench draws
    materials from chests you own in the same building.

    THE GAME CANNOT DO IT ALONE. Its crafting menu lists only what the pack
    holds, and the server took every input out of the pack and refused one the
    pack lacked, so a chest beside the bench was no use. The engine now has a
    bench's stock (craftStock, fork #116): the containers named here when the
    bench is pressed open as the person takes that bench and close when they
    leave it. While open, the pack the client is sent has the chests' plain
    items in it as well, so the menu lists them, and a craft takes from the
    pack first and from the chests for the rest. onCraft is told which part
    came out of which chest (its eighth argument), and benchStock below is
    asked again there, because the building may have changed hands since.

    "Chests you own in the same building" is read the way the property rules
    read storage: every container standing in the bench's cell, when the cell
    is a building and the person pressing holds it (holderOf, so a lapsed
    claim is no claim). A partner with the master key or a guest is not the
    holder, and a bench outdoors is in no building, so both get the pack
    alone. Furniture chests the holder set down are containers in the cell
    like the rest. The nearest chest to the bench is drawn from first.

    A press on anything that is not a bench leaves the last one named, and
    that does no harm: a stock opens only at its own bench, and the engine
    drops it when another bench is taken or this one is left.
  */
  var STOCK_PROPERTY = 'craftStock';
  var stockWarned = false;

  /* The containers this person's bench may draw from: theirs, in its building, nearest first. */
  function stockFor(actorId, benchId) {
    if (!benchId) { return []; }
    var cell = '', pos = null;
    try {
      cell = String(mp.get(benchId, 'worldOrCellDesc') || '');
      pos = mp.get(benchId, 'pos');
    } catch (e) { return []; }
    if (!cell || !pos) { return []; }
    var held = holderOf(cell);
    var pid = 0;
    try { pid = Number(mp.get(actorId, 'profileId')) || 0; } catch (e) { pid = 0; }
    if (!held || !pid || held.by !== pid) { return []; }
    var near = [];
    try { near = mp.getNeighborsByPosition(cell, pos) || []; } catch (e) { return []; }
    var found = [];
    for (var i = 0; i < near.length; i++) {
      var id = near[i];
      if (!id || id === actorId || id === benchId) { continue; }
      var its = '', base = '', at = null;
      try {
        its = String(mp.get(id, 'worldOrCellDesc') || '');
        base = String(mp.get(id, 'baseDesc') || '');
        at = mp.get(id, 'pos');
      } catch (e) { continue; }
      if (its !== cell || !at || !kindIsContainer(base)) { continue; }
      // Storage somebody else claimed in this building is theirs, not the bench's (#7471),
      // and a group's coffer is the group's.
      var claimedBy = storageHolder(containerDesc(id));
      if ((claimedBy && claimedBy.by !== pid) || cofferOf(containerDesc(id))) { continue; }
      var dx = at[0] - pos[0], dy = at[1] - pos[1], dz = at[2] - pos[2];
      found.push({ id: id, d: dx * dx + dy * dy + dz * dz });
    }
    found.sort(function (a, b) { return a.d - b.d || a.id - b.id; });
    return found.map(function (f) { return f.id; });
  }

  /*
    Named on the press, before the engine opens the bench. A container in a
    held building loses what its days have taken when it is opened (the
    durability block's dull clock), so each chest is brought up to date the
    same way before its contents are shown at the bench.
  */
  function nameBenchStock(actorId, benchId) {
    var from = stockFor(actorId, benchId);
    var wear = g.__thornswoodDurability;
    for (var i = 0; i < from.length; i++) {
      if (wear && wear.opened) {
        try { wear.opened(from[i]); } catch (e) { plog('the dull clock threw on', from[i].toString(16), 'at a bench:', e); }
      }
    }
    try {
      mp.set(actorId, STOCK_PROPERTY, from.length ? { bench: benchId, from: from } : null);
    } catch (e) {
      // An engine before fork #116 has no such property, and says so on
      // every press; once is enough to know which engine this is.
      if (!stockWarned) {
        stockWarned = true;
        plog('a bench could not be given its chests (craftStock):', e);
      }
    }
  }

  /*
    At the craft: the chests open at this bench, and a refusal when the craft
    draws on them and they are no longer this person's. draws is onCraft's
    eighth argument, what the engine is about to take from them; the engine
    takes nothing from either the pack or the chests when this refuses.
    Somebody who lost the building while standing at its bench has the
    stock taken away there and then, so the next pack they are sent is
    their own.
  */
  function benchStock(actorId, benchId, draws) {
    var s = null;
    try { s = mp.get(actorId, STOCK_PROPERTY); } catch (e) { s = null; }
    if (!s || !s.open || Number(s.bench) !== Number(benchId) || !Array.isArray(s.from)) {
      return { from: [], refusal: '' };
    }
    var cell = '';
    try { cell = String(mp.get(benchId, 'worldOrCellDesc') || ''); } catch (e) { cell = ''; }
    var held = cell ? holderOf(cell) : null;
    var pid = 0;
    try { pid = Number(mp.get(actorId, 'profileId')) || 0; } catch (e) { pid = 0; }
    if (held && pid && held.by === pid) { return { from: s.from.slice(), refusal: '' }; }
    try { mp.set(actorId, STOCK_PROPERTY, null); } catch (e) { }
    if (Array.isArray(draws) && draws.length) {
      return { from: [], refusal: 'The chests here are not yours any more, so the bench has only what you carry.' };
    }
    return { from: [], refusal: '' };
  }

  /*
    The holder of this building, if they are standing near this person.

    'Near' is the engine's own answer: getNeighborsByPosition is what the server
    uses everywhere else to mean 'people who can see each other'. Somebody who is
    not online is not in it, which is the whole point.

    IT WAS NEVER ASKED PROPERLY, so until 24 September nobody but the person
    pressing could ever count as the holder standing there. Read in the fork:
    ScampServer::GetNeighborsByPosition takes a cell or world descriptor and a
    position, and NapiHelper::ExtractString throws on anything that is not a
    string. This passed the actor's form id alone, so every call threw into
    its own catch and the list was always empty, so a smith cutting a mold for
    somebody else was told the holder was not there with the holder standing
    beside them: test-mold-key.js runs the old body against an engine that
    answers the way the fork does, and that is what it says. The farming
    block's nearestPlot asks it the right way, and so does this now.

    PEOPLE ONLY. The engine hands back everything in the squares around a
    position, chests and NPCs with it, and a chest with the deed in it is not
    a householder at the door. So only the people online are looked at. The
    same filter steps over the empty slots a server built before #529 puts at
    the front of the list (the fork made the array at its full length and then
    appended); the fork now hands back the ids alone.

    THE HOLDER BEFORE ANY DEED, AND THE PRESSER BEFORE ANYBODY NEARBY (#529).
    It used to take the first person it came to who was either, neighbours
    first, so somebody standing there with a stolen deed was handed the mold
    ahead of the holder beside them. Now the holder counts first, wherever
    they stand in the list, and a deed carrier only when the holder is not
    there; within each, the person pressing is asked before anybody else.
  */
  function holderNearby(actorId, building, held) {
    var near = [];
    try {
      var cell = String(mp.get(actorId, 'worldOrCellDesc') || '');
      var pos = mp.get(actorId, 'pos');
      if (cell && pos) { near = mp.getNeighborsByPosition(cell, pos) || []; }
    } catch (e) { near = []; }
    var online = [];
    try { online = mp.get(0, 'onlinePlayers') || []; } catch (e) { online = []; }
    var all = [actorId];
    for (var n = 0; n < near.length; n++) {
      if (near[n] !== actorId && online.indexOf(near[n]) !== -1) { all.push(near[n]); }
    }
    var pids = [];
    for (var i = 0; i < all.length; i++) {
      var pid = 0;
      try { pid = Number(mp.get(all[i], 'profileId')) || 0; } catch (e) { pid = 0; }
      pids.push(pid);
      if (pid && pid === held.by) { return { actorId: all[i], profileId: pid }; }
    }
    for (var j = 0; j < all.length; j++) {
      if (holdsDeed(all[j], building)) { return { actorId: all[j], profileId: pids[j] }; }
    }
    return null;
  }

  /*
    The claim whose ground covers this plot, or null.

    This is the half of 'a home and its farm are one claim' that the farming
    block reads. It is asked BEFORE farming looks at its own claims, so ground
    outside somebody's front door belongs to the house rather than to whoever
    said /claim in the field next to it.

    The radius is the farming block's own, because two different radii would be
    two different sizes of farm depending on which half of the code you asked.
  */
  function coversGround(ground) {
    if (!ground || !ground.cell || !ground.pos) { return null; }
    var radius = 1200;
    var P = g.__thornswoodProgression;
    try {
      var n = P.TABLE.tuning.farming.claimRadius;
      if (typeof n === 'number' && n > 0) { radius = n; }
    } catch (e) { }
    var within = radius * radius;
    for (var b in claims) {
      if (!Object.prototype.hasOwnProperty.call(claims, b)) { continue; }
      var c = claims[b];
      if (!c.ground || c.ground.cell !== ground.cell) { continue; }
      var dx = c.ground.pos[0] - ground.pos[0];
      var dy = c.ground.pos[1] - ground.pos[1];
      if ((dx * dx + dy * dy) > within) { continue; }
      if (!holderOf(b)) { continue; }
      return { by: c.by, name: c.name, building: b, property: nameOf(b) };
    }
    return null;
  }


  /*
    ------------------------------------------- the hold's ledger and its board

    Patrick's design, 21 September: a notice's fee goes to the hold, and
    rent, Merchant's Guild price lists and Free Skyrim Trading Company
    payment are the hold's business too. funds is each hold's ledger of what
    has been paid in, a record on the server; notices are what hang on its
    board.

    THE HOLD'S BOX IS THE ONE ON ITS BOARD (#2298). Patrick, 15 October,
    decision 3 A: the container a steward used to mark as a hold's box from
    the Office page is retired, and the drop box on the board's post is the
    only box. Its rules are the drop box block below. A chest that was
    marked is an ordinary container again, and Skyrim decides what goes in
    it, as for any other.

    Standing at a hold's board is standing at the hold (boardHere): within
    reach of the board's spot. A steward who moves the board moves its box
    with it.
  */
  var funds = loadPart('funds', {});
  var notices = loadPart('notices', {});
  var GOLD_ID = 0x0000000F;
  var NOTICE_FEE = 20;
  var JOB_FEE = 30;
  var ROOM_BOARD = 'testroom';
  var boardFees = loadPart('boardFees', {});
  var boardFeeShares = loadPart('boardFeeShares', {});
  var BOARD_FEE_KINDS=['notice','job','letter','parcel','haul'];
  function boardDeletedShare(hold,kind){var v=boardFeeShares[hold]&&boardFeeShares[hold][kind];return Number.isInteger(v)&&v>=0&&v<=100?v:50;}
  function boardFeeDeleted(hold,kind,fee){
    // No court in the test room. Keep only the job reward in escrow.
    return hold === 'testroom' ? fee : Math.floor(fee*boardDeletedShare(hold,kind)/100);
  }
  function boardFeeWhat(row){
    if(row.kind!=='post')return row.kind==='letter'?'Letter':row.kind==='haul'?'Company job':'Parcel';
    var made=row.data.made||{};
    return made.wanted?'Wanted poster':made.job?'Job':'Notice';
  }
  function settledBoardCost(row,fee){
    var deleted=row.data.deletedFee;
    // Old durable debits carried the whole fee to the court.
    if(!Number.isSafeInteger(deleted)||deleted<0||deleted>fee)return row.data.cost;
    var court=fee-deleted,hold=row.data.hold;
    // What the Steward's Board takings adds up (boardTakings).
    if(row.data.made){row.data.made.fee=fee;row.data.made.court=court;}
    if(court>0)courtCredit(hold,court,'fee',boardFeeWhat(row)+' on the '+HOLD_TOWN[hold]+' board');
    return row.data.cost-fee;
  }
  function boardRuleAllowed(pid){var policy=g.__thornswoodStaffPermissions;return policy?policy.allows(pid,'rules','admin'):!!(g.__thornswoodCommandRoles&&g.__thornswoodCommandRoles.admin(pid));}
  function boardRuleRows(pid){
    if(!boardRuleAllowed(pid))return null;
    return LEDGER_HOLDS.filter(h=>Object.prototype.hasOwnProperty.call(boards,h)).map(function(hold){
      return {hold:hold,name:boards[hold].where||hold,rows:BOARD_FEE_KINDS.map(function(kind){
        return {kind:kind,amount:boardFeeNow(hold,kind),deleted:boardDeletedShare(hold,kind)};
      })};
    });
  }
  function setBoardRule(pid,hold,kind,expectedAmount,expectedDeleted,amount,deleted){
    var rows=boardRuleRows(pid), group=rows&&rows.find(r=>r.hold===hold), row=group&&group.rows.find(r=>r.kind===kind);
    if(!row||row.amount!==expectedAmount||row.deleted!==expectedDeleted||!Number.isSafeInteger(amount)||amount<0||amount>1000000||!Number.isInteger(deleted)||deleted<0||deleted>100)return false;
    var oldFees=boardFees,oldShares=boardFeeShares;
    boardFees=Object.assign({},oldFees,{[hold]:Object.assign({},oldFees[hold],{[kind]:amount})});
    boardFeeShares=Object.assign({},oldShares,{[hold]:Object.assign({},oldShares[hold],{[kind]:deleted})});
    if(save(true))return true;
    boardFees=oldFees;boardFeeShares=oldShares;return false;
  }
  function boardFeeNow(hold,kind){
    var def=kind==='notice'?NOTICE_FEE:kind==='job'?JOB_FEE:kind==='haul'?(g.__thornswoodCompany&&g.__thornswoodCompany.haulFee?g.__thornswoodCompany.haulFee():JOB_FEE):LETTER_FEE;
    return boardFee(hold,kind,def);
  }
  function boardFee(hold, type, fallback) {
    var value = boardFees[hold] && boardFees[hold][type];
    return Number.isSafeInteger(value) && value >= 0 ? value : fallback;
  }
  /*
    A POST HAS A TITLE AND A BODY (#2554). Patrick, 15 Oct: "the Jobs and
    Notices need a title and a body", the title up to 60 characters and the
    body up to 600, both required. The server checks both, not only the
    page, and refuses before any gold is taken.
  */
  var POST_TITLE_CHARS = 60;
  var POST_BODY_CHARS = 600;
  /*
    A LETTER, #1374. 35 gold up front, the same for everybody. LETTER_FEE is
    the board's and stays on the hold's ledger like a notice's. LETTER_PAY is
    the courier's: it is counted on the same ledger while the letter is up and
    paid back out of it, to the courier on delivery or to the sender on an
    /unpin. It is the sender's gold moved, never new gold. There is no
    courier cooldown; the sender's gold is the limit.

    LETTER_REACH is the trade's 700 units, about 10 metres, which is the reach
    the page gives a delivery. deliver reads the trade block's own number when
    that block is loaded, so the two cannot drift apart.
  */
  var LETTER_FEE = 20;
  var LETTER_PAY = 15;
  var LETTER_CHARS = 600;
  // The newest papers a board shows, beside every proclamation; the rest are counted as older.
  var WALL_ROWS = 40;
  /*
    A PARCEL, #4560 (Patrick, 12 Nov): the board's LETTER_FEE and a courier
    pay the sender names, never less than PARCEL_PAY_MIN, held on the ledger
    like a haul's pay. See postParcel.
  */
  var PARCEL_PAY_MIN = 15;
  var LETTER_REACH = 700;

  function loadPart(key, fallback) {
    var o = registerRead.doc;
    var v = o && o[key];
    return (v && typeof v === 'object') ? v : fallback;
  }

  /** The hold whose notice board this character is standing at, or ''. */
  function holdStanding(actorId) {
    var hold = boardHere(actorId);
    return hold === 'testroom' ? '' : hold || '';
  }

  /*
    COIN ONTO A HOLD'S LEDGER, FROM WHATEVER TOOK IT (#1394).

    The notice and job fees count themselves where they are taken, in post
    below. A carriage or ferry fare is taken by the carriages block, and the
    company's haul (#1393) will be another, so the counting is one function
    with a reason rather than each of them reaching into funds. The coin has
    already left a pack when this is called: this counts it, the way a
    notice fee is counted, and creates nothing.

    The ten holds are the ten every ledger in this file uses. Any other name
    is refused rather than opened, so a slip in a caller cannot start a
    treasury nobody can find. So is anything but a whole number above 0:
    taking coin back off a ledger is a payout, and that is its own word.
  */
  var LEDGER_HOLDS = ['whiterun', 'solitude', 'riften', 'markarth', 'windhelm',
                      'falkreath', 'morthal', 'dawnstar', 'winterhold', 'ravenrock'];

  function deposit(hold, amount, reason) {
    var key = String(hold || '').toLowerCase();
    var n = Number(amount);
    if (LEDGER_HOLDS.indexOf(key) < 0) { return false; }
    if (!Number.isInteger(n) || n <= 0) { return false; }
    funds[key] = (Number(funds[key]) || 0) + n;
    save();
    plog(n, 'gold onto', key + '\'s ledger:', String(reason || 'no reason given'));
    return true;
  }

  /*
    COIN OFF A HOLD'S LEDGER (#1393), deposit's other half.

    Only the payouts docs/systems/trading-company.md names take coin off a
    ledger: a haul's pay to its hauler, and a haul's pay back to its poster.
    A letter's 15 is the other, and payHeld pays that. The caller owes the
    same count into a pack in the same register write (owe, #4258), so the
    coin was already in the world: this counts it off, and creates nothing.

    HELD PAY STAYS ON THE LEDGER. An open letter's 15 (#1374: letter, not
    down, pay above 0), an open haul's pay and an open job's reward (#2554)
    are counted here until they are paid or handed back, and so is gold owed
    to somebody who was away when it came down (owed, see handHaul). A withdrawal never takes
    them: what is left after it is never less than what is still held, so a
    courier or a hauler is never refused because the ledger was spent.
    `releasing` is the one letter, haul or job on this hold's board whose own held
    gold this is, so paying a haul out of its own pay is not refused for
    being held, and never more than it holds.

    mayWithdraw answers why not, or '' when it may. withdraw takes it off
    and answers true, or false with nothing changed.
  */
  /** What one post holds on its ledger: an open letter's or haul's pay, a job's reward, or gold owed. */
  function noticeHolds(x) {
    // Letters and hauls are jobs too (job: true), so this is every one of them.
    if (!x || !x.job) { return 0; }
    // Owed: a haul's gold, or a letter's 15 a guard sent back (#502), held
    // for somebody who was away.
    var owed = Math.floor(Number(x.owed)) || 0;
    if (owed > 0) { return owed; }
    if (x.down) { return 0; }
    var pay = Math.floor(Number(x.pay)) || 0;
    return pay > 0 ? pay : 0;
  }

  function heldOn(hold, releasing) {
    var list = notices[hold] || [];
    var held = 0;
    for (var i = 0; i < list.length; i++) {
      if (list[i] !== releasing) { held += noticeHolds(list[i]); }
    }
    return held;
  }

  function mayWithdraw(hold, amount, releasing) {
    var key = String(hold || '').toLowerCase();
    var n = Number(amount);
    var roomReward = key === 'testroom' && boards.testroom && releasing && releasing.job;
    if (!roomReward && LEDGER_HOLDS.indexOf(key) < 0) { return 'that is not one of the ten ledgers.'; }
    if (!Number.isInteger(n) || n <= 0) { return 'that is not a whole number of gold.'; }
    if (releasing) {
      if ((notices[key] || []).indexOf(releasing) < 0 || !noticeHolds(releasing)) { return 'that is not held on ' + key + '\'s ledger.'; }
      if (n > noticeHolds(releasing)) { return 'that is more than it holds.'; }
    }
    var have = Number(funds[key]) || 0;
    var held = heldOn(key, releasing || null);
    if (have - n < held) {
      return key + '\'s ledger has ' + have + ' gold, and ' + held + ' of it is held for letters, hauls and jobs.';
    }
    return '';
  }

  function withdraw(hold, amount, reason, releasing) {
    if (mayWithdraw(hold, amount, releasing)) { return false; }
    var key = String(hold).toLowerCase();
    var n = Number(amount);
    // Its callers write the register once whatever the gold went to is in it too (#4258).
    funds[key] = (Number(funds[key]) || 0) - n;
    plog(n, 'gold off', key + '\'s ledger:', String(reason || 'no reason given'));
    return true;
  }

  /*
    ------------------------------------- THE DROP BOX ON THE BOARD (#2298)

    Patrick, 12 October, every rule below is his:
      - The box sits on a shelf on the board's right post, and E on it does
        only the box; E on the board does only the board.
      - What goes in: gold (rent among it), and the Free Skyrim Trading
        Company's drop offs, left for somebody who was not there to take
        them, which a steward hands out. Carriage and ferry fares go in by
        themselves, as real gold, each time a fare is paid.
      - Notice-board fees are split at posting: the court share enters this
        box, the deleted share leaves the world, and only held reward remains
        on the ledger. Older pending posts keep their original settlement.
      - Anybody may take back what they put in, rent included: then the rent
        simply is not paid any more. That hold's officers may take anything.
      - Every deposit and every take is recorded with the character's name,
        what, how much and when.
      - A person sees only what they put in, gold too: only the gold they
        added, never the box's total. Only the officers see everything, and
        only they get the Records button: what is in it now, what has left,
        who added and who took what, and when.

    WHY THE SERVER'S RECORD IS THE BOX, AND NOT A CONTAINER. A Skyrim
    container shows whoever opens it everything in it, and the server sends a
    container's whole inventory to every client that has it in view
    (MpObjectReference::VisitProperties in the fork). So the box is an
    activator (ThornswoodDropBox) the server stands beside its board
    (standBoard, #2516), E on it is answered here with the box's own panel
    (boardActivated), and what is in the box is this record, one copy, never
    a count beside a chest that can drift from it. The box is at the board:
    standing at the board's spot is standing at the box (boardHere), as it
    always was.

    WHO IS AN OFFICER OF A HOLD (Patrick, 15 October, #2298 and #2551): that
    hold's Court, its Jarl and its Steward, read through officeOf. An officer
    of one hold is anybody at another hold's box (boxOfficer), and a guard is
    anybody at every box (Patrick, 21 December, #9817).

    Every line here comes from the box's own panel (game/ui/thornswood-box.js)
    and is never typed (Patrick, 4 Oct: no chat commands for what people do).
  */
  var dropbox = loadPart('dropbox', {});
  var rideJourneys = loadPart('rideJourneys', {});
  var BOX_LOG_KEEP = 500;
  var BOX_RECORDS_SHOWN = 150;
  var BOX_FOR_CHARS = 60;
  var BOX_LEAVE_FEE = 20;
  var BOX_VIEW_PROPERTY = 'thornswoodBoxView';
  var boxViewScript = [
    '(function(){',
    '  try {',
    '    var v = ctx.value;',
    '    if (!v || typeof v !== "object") { return; }',
    '    var st = ctx.state;',
    '    if (!st) { return; }',
    '    if (st.thornswoodBoxAt === v.at) { return; }',
    '    st.thornswoodBoxAt = v.at;',
    // The most somebody can carry is theirs to read: the game adds up what a race, a perk and a potion give.
    '    var pc = ctx.sp.Game.getPlayer();',
    '    if (pc) { v = Object.assign({}, v, { carryMax: pc.getActorValue("CarryWeight") }); }',
    '    var body = JSON.stringify(v);',
    '    var src = "(function(){try{" +',
    '      "var d=" + body + ";window.thornswoodBoxView=d;" +',
    '      "if(window.thornswoodBox&&window.thornswoodBox.setData){window.thornswoodBox.setData(d);}" +',
    '      "}catch(e){}})();";',
    '    try { ctx.sp.browser.executeJavaScript(src); } catch (e) { }',
    '  } catch (e) { }',
    '})();'
  ].join('\n');
  try {
    mp.makeProperty(BOX_VIEW_PROPERTY, {
      isVisibleByOwner: true, isVisibleByNeighbors: false,
      updateOwner: boxViewScript, updateNeighbor: ''
    });
  } catch (e) { /* made by an earlier load. harmless. */ }

  function dropboxOf(hold) {
    var d = dropbox[hold];
    if (!d || typeof d !== 'object') { d = dropbox[hold] = {}; }
    if (!Array.isArray(d.items)) { d.items = []; }
    if (!Array.isArray(d.log)) { d.log = []; }
    if (!(Number(d.next) > 0)) { d.next = 1; }
    return d;
  }

  function characterName(actorId) {
    try {
      var ap = mp.get(actorId, 'appearance');
      if (ap && ap.name) { return String(ap.name); }
    } catch (e) { }
    return 'somebody';
  }

  /*
    An item's name for the panel and the record. A stack with a name of its
    own (a key, a deed) keeps it; gold is gold; anything else is named out of
    the two generated name tables /give reads, when this file has them.
  */
  var boxNames = null;
  /** Decoded base name by its whole descriptor, or '' when unknown. Read only. */
  function baseItemName(baseId) {
    var base = Number(baseId) || 0;
    if (base === GOLD_ID) { return 'Gold'; }
    if (!boxNames) {
      boxNames = {};
      var tables = [];
      if (typeof ITEM_NAMES !== 'undefined') { tables.push(ITEM_NAMES); }
      if (typeof ADMIN_ITEMS !== 'undefined') { tables.push(ADMIN_ITEMS); }
      for (var t = 0; t < tables.length; t++) {
        for (var k in tables[t]) {
          if (!Object.prototype.hasOwnProperty.call(tables[t], k)) { continue; }
          var row = tables[t][k];
          var at = String((row && row[1]) || '').toLowerCase();
          if (at && !Object.prototype.hasOwnProperty.call(boxNames, at)) { boxNames[at] = row[0]; }
        }
      }
    }
    var desc = '';
    try { desc = String(mp.getDescFromId(base) || '').toLowerCase(); } catch (e) { desc = ''; }
    if (desc && Object.prototype.hasOwnProperty.call(boxNames, desc)) { return boxNames[desc]; }
    return '';
  }

  function itemName(entry) {
    if (entry && typeof entry.name === 'string' && entry.name) { return entry.name; }
    if (entry && typeof entry.baseId === 'string') {
      if (boxGold(entry.baseId)) { return 'Gold'; }
      var id = entry.baseId === 'made' ? 0 : idOf(entry.baseId);
      return (id && baseItemName(id)) || 'something (' + entry.baseId + ')';
    }
    var base = Number(entry && entry.baseId) || 0;
    var name = baseItemName(base);
    if (name) { return name; }
    var desc = '';
    try { desc = String(mp.getDescFromId(base) || '').toLowerCase(); } catch (e) { desc = ''; }
    return desc ? 'something (' + desc + ')' : 'something';
  }

  /*
    What a chest's window says beside a name: the kind a thing is filed under
    and what one of it weighs, read once a record out of its DATA. The weight
    is a float at a place of its own in each type; a potion and a dish are one
    type, told apart by bit 2 of ENIT's second word. A brew made at a lab has
    no record, and says nothing.
  */
  var PIECE_KINDS = {
    WEAP: ['weapon', 4], AMMO: ['weapon', 16], ARMO: ['apparel', 4], ALCH: ['potion', 0], INGR: ['ingredient', 4],
    BOOK: ['book', 12], SCRL: ['scroll', 4], KEYM: ['key', 4], MISC: ['misc', 4], SLGM: ['misc', 4], LIGH: ['misc', 44]
  };
  var pieceFactsSeen = {};
  function pieceFacts(baseId) {
    var id = Number(baseId) || 0;
    if (id === GOLD_ID) { return { cat: 'gold', w: 0 }; }
    if (Object.prototype.hasOwnProperty.call(pieceFactsSeen, id)) { return pieceFactsSeen[id]; }
    var out = { cat: 'misc', w: null };
    var res = null;
    try { res = mp.lookupEspmRecordById(id) || null; } catch (e) { res = null; }
    var rec = res && res.record;
    var kind = rec && PIECE_KINDS[String(rec.type || '')];
    if (!kind) { return out; }
    out.cat = kind[0];
    (rec.fields || []).forEach(function (f) {
      if (!f || !f.data) { return; }
      var b = Uint8Array.from(f.data);
      var type = String(f.type);
      if (type === 'DATA' && b.length >= kind[1] + 4) {
        var w = new DataView(b.buffer).getFloat32(kind[1], true);
        if (isFinite(w) && w >= 0) { out.w = Math.round(w * 100) / 100; }
      } else if (type === 'ENIT' && kind[0] === 'potion' && b.length >= 8 && (b[4] & 2)) { out.cat = 'food'; }
    });
    pieceFactsSeen[id] = out;
    return out;
  }

  /*
    May this person take anything out of this hold's box: its officers,
    that hold's Court, Jarl and Steward (Patrick, 15 October, #2298, #2551),
    and only at that hold's box. A guard sees what they put in and what is
    left for them, like anybody (Patrick, 21 December, #9817).
  */
  function boxOfficer(hold, profileId) {
    var pid = Number(profileId) || 0;
    if (!pid || !hold) { return false; }
    return isCourtOf(pid, hold) || isStewardOf(pid, hold);
  }

  function boxLog(hold, row) {
    var d = dropboxOf(hold);
    row.at = Date.now();
    d.log.push(row);
    if (d.log.length > BOX_LOG_KEEP) { d.log.splice(0, d.log.length - BOX_LOG_KEEP); }
  }

  function fareGroupKey(row) {
    return row.fareDriver && /^[a-z0-9-]+:[a-z0-9:-]+$/.test(row.fareDriver.key) ? row.fareDriver.key : 'legacy';
  }

  function fareGroups(box) {
    var totals = Object.assign(Object.create(null), box.fareTotals || {});
    var groups = Object.create(null);
    Object.keys(totals).forEach(function (key) {
      var t = totals[key];
      if (t && Number.isSafeInteger(t.total) && t.total >= 0) {
        groups[key] = { key: key, driver: t.driver, total: t.total, rows: [] };
      }
    });
    for (var i = box.log.length - 1; i >= 0; i--) {
      var row = box.log[i];
      if (row.act !== 'in' || row.byName !== 'Carriage and ferry fares') { continue; }
      var key = fareGroupKey(row);
      if (!groups[key]) { groups[key] = { key: key, driver: row.fareDriver && row.fareDriver.driver || 'Earlier fares', total: 0, rows: [] }; }
      if (!totals[key]) { groups[key].total += Math.max(0, Number(row.count) || 0); }
      groups[key].rows.push({ at: row.at, count: Number(row.count) || 0, route: row.fareDriver && row.fareDriver.route || row.note || '' });
    }
    return Object.keys(groups).map(function (key) { return groups[key]; });
  }

  function recordFare(box, driver, amount) {
    if (!box.fareTotals) { box.fareTotals = {}; }
    var key = fareGroupKey({ fareDriver: driver });
    if (!Object.prototype.hasOwnProperty.call(box.fareTotals, key)) {
      var old = fareGroups(box).find(function (group) { return group.key === key; });
      box.fareTotals[key] = { driver: driver && driver.driver || 'Earlier fares', total: old ? old.total : 0 };
    }
    box.fareTotals[key].total += amount;
  }

  // What this person owes in rent now, and when more of it falls due; null for somebody who neither rents nor owes.
  function rentStanding(profileId) {
    var owed = rentOwedBy(profileId).reduce(function (sum, row) {
      var debt = row.before ? arrearsRow(row.building, profileId) : claims[row.building].rent;
      return sum + (Number(debt.owed) || 0);
    }, 0);
    var next = 0;
    for (var b in claims) {
      if (!Object.prototype.hasOwnProperty.call(claims, b)) { continue; }
      var c = claims[b];
      if (!c || c.by !== profileId || !c.rent || !(Number(c.rent.amount) > 0)) { continue; }
      var at = (Number(c.rent.since) || Number(c.at) || 0) + (Number(c.rent.everyDays) || 7) * 86400000;
      if (!next || at < next) { next = at; }
    }
    return owed || next ? { owed: owed, nextMs: next ? Math.max(0, next - Date.now()) : 0 } : null;
  }

  /*
    What the box's panel shows this person. Filtered here, never in the page:
    somebody who is not an officer is sent their own rows and nothing else,
    and never the box's total.
  */
  function boxRecipient(it, actorId, profileId) {
    // Only a bound character can collect a named delivery. Older name-only
    // deliveries remain available through the steward, who can identify them.
    return Number(it.forPid) > 0 && Number(it.forPid) === Number(profileId);
  }

  function boxAllowed(it, actorId, profileId, hold) {
    var own = Number(it.by) > 0 && Number(it.by) === Number(profileId);
    if (it.kind === 'letter') return boxRecipient(it, actorId, profileId);
    if (own || boxRecipient(it, actorId, profileId)) { return true; }
    if (isStewardOf(profileId, hold)) { return true; }
    var rent = it.kind === 'stall-rent' || (Array.isArray(it.rent) && it.rent.length > 0);
    return rent && isCourtOf(profileId, hold);
  }

  function boxView(actorId, profileId, hold, said, withRecords) {
    var d = dropboxOf(hold);
    var officer = boxOfficer(hold, profileId);
    var steward = isStewardOf(profileId, hold);
    var rows = [];
    var mineGold = 0;
    var allGold = 0;
    for (var i = 0; i < d.items.length; i++) {
      var it = d.items[i];
      var gold = boxGold(it.baseId) ? (Number(it.count) || 0) : 0;
      var mine = Number(it.by) === Number(profileId) && Number(it.by) > 0;
      if (mine) { mineGold += gold; }
      if (!boxAllowed(it, actorId, profileId, hold)) { continue; }
      var countVisible = Number(it.count) || 0;
      if (!mine && !steward && !boxRecipient(it, actorId, profileId) && it.kind !== 'stall-rent') {
        countVisible = (it.rent || []).reduce(function (sum, r) { return sum + (Number(r.amount) || 0); }, 0);
      }
      if (gold) allGold += countVisible;
      var facts = pieceFacts(typeof it.baseId === 'string' ? (it.baseId === 'made' ? 0 : idOf(it.baseId)) : it.baseId);
      // Which place its rent went to, one name each.
      var paidFor = (it.kind === 'stall-rent' ? ['a market stall'] : (it.rent || []).map(function (r) { return nameOf(r.building); }))
        .filter(function (name, at, all) { return all.indexOf(name) === at; });
      rows.push({ n: it.n, who: it.name || 'somebody', what: it.what || 'something',
                  count: countVisible, at: Number(it.at) || 0, forName: it.forName || '',
                  kind: it.kind || '', mine: mine, forYou: boxRecipient(it, actorId, profileId), gold: !!gold, rent: paidFor.length > 0,
                  rentFor: paidFor.join(', '), cat: gold ? 'gold' : facts.cat, w: gold ? null : facts.w });
    }
    var pack = [];
    var packGold = 0;
    var carried = 0;
    var inv = null;
    try { inv = mp.get(actorId, 'inventory'); } catch (e) { inv = null; }
    var entries = (inv && inv.entries) || [];
    for (var p = 0; p < entries.length; p++) {
      var e = entries[p];
      if (!e) { continue; }
      var held = pieceFacts(e.baseId);
      carried += (held.w || 0) * (Number(e.count) || 0);
      if (Number(e.baseId) === GOLD_ID) { packGold += Number(e.count) || 0; continue; }
      if (e.worn || e.wornLeft) { continue; }
      pack.push({ mark: stackMark(e), what: itemName(e), count: Number(e.count) || 0, cat: held.cat, w: held.w });
    }
    var letters = (notices[hold] || []).map(function (n, index) { return { n: n, index: index }; }).filter(function (x) {
      return x.n && x.n.letter && !x.n.parcel && !x.n.down && !x.n.taken && Number(x.n.toPid) === Number(profileId);
    }).map(function (x) { return { index: x.index + 1, from: x.n.name, at: x.n.at }; });
    var view = {
      open: true, hold: hold, where: (boards[hold] && boards[hold].where) || HOLD_TOWN[hold] || hold,
      officer: officer, steward: steward, rows: rows, letters: letters, mineGold: mineGold, packGold: packGold, pack: pack,
      name: characterName(actorId), carried: Math.round(carried * 10) / 10, fee: BOX_LEAVE_FEE, rent: hold === ROOM_BOARD ? null : rentStanding(profileId),
      said: said || ''
    };
    view.taxOwed = hold === ROOM_BOARD ? 0 : taxOwedBy(profileId, hold);
    if (steward) { view.fareGroups = fareGroups(d); }
    if (officer) {
      view.allGold = allGold;
      if (withRecords && steward) {
        var recs = [];
        for (var r = d.log.length - 1; r >= 0 && recs.length < BOX_RECORDS_SHOWN; r--) {
          var l = d.log[r];
          var fare = l.byName === 'Carriage and ferry fares';
          recs.push({ at: l.at, act: l.act, who: l.whoName || 'somebody', by: l.byName || '',
                      kind: fare ? 'fare' : l.act === 'rent' || l.act === 'tax' || /rent/i.test(l.note || '') ? 'rent' : 'item',
                      driver: fare && l.fareDriver ? l.fareDriver.driver : '', route: fare && l.fareDriver ? l.fareDriver.route : '',
                      what: l.what || '', count: l.count, forName: l.forName || '', note: l.note || '' });
        }
        view.records = recs;
      }
    }
    return view;
  }

  var boxShownAt = 0;
  function showBox(actorId, view) {
    var payload = JSON.parse(JSON.stringify(view));
    boxShownAt = Math.max(Date.now(), boxShownAt + 1);
    payload.at = boxShownAt;
    try { mp.set(actorId, BOX_VIEW_PROPERTY, payload); } catch (e) {
      plog('could not send the drop box panel to', Number(actorId).toString(16) + ':', e);
    }
  }

  /*
    Gold in. Rent first, as putting gold in the box always did: what the
    payer owes on their places is paid down, and the entry remembers how much
    went to which place, so taking that gold back makes it owed again.
    What the payer still owes on a place they no longer hold (#3893) is paid
    first, then the places they hold.

    PAYING NEVER MOVES THE RENT CLOCK (#3891). Paying off everything owed
    used to start the clock again from the payment, which threw away the
    part of the period already gone: taking the gold back left the debt owed
    again on a clock that had moved, so it never grew, and paying just
    before each charge put the next one a whole period later. rentDue keeps
    since at the start of the period the place is in, and only rentDue
    moves it.
  */
  function boxPutGold(hold, actorId, profileId, amount) {
    var n = Math.floor(Number(amount));
    if (!(n > 0) || String(n) !== String(amount).trim()) { return 'Say how much gold, as a whole number.'; }
    // Into the register only once the pack's take is saved (#4901): landBoxGold.
    var r = packs.begin(actorId, goldCut(n, 'You do not have ' + n + ' gold in one purse.'), 'box-gold',
                        { hold: hold, n: n, who: characterName(actorId) });
    if (r.why) { return r.why; }
    return r.line || ('The ' + n + ' gold goes in the box once your pack is saved, in a moment.');
  }

  /* Gold in, once its take out of the pack is saved (#4901). Answers the line for whoever put it in. */
  function landBoxGold(row, landed) {
    var hold = row.data.hold, n = row.data.n, who = row.data.who;
    var profileId = row.human.profileId;
    if (!landed) {
      return 'Your pack was not saved with the ' + n + ' gold out of it, so it is still in your pack and not in the box.';
    }
    var owed = hold === ROOM_BOARD ? [] : rentOwedBy(profileId);
    var left = n;
    var rent = [];
    for (var i = 0; i < owed.length && left > 0; i++) {
      var take = 0;
      if (owed[i].before) {
        take = arrearsPay(owed[i].building, profileId, left);
      } else {
        var c = claims[owed[i].building];
        if (!c || !c.rent) { continue; }
        var due = Number(c.rent.owed) || 0;
        take = left >= due ? due : left;
        c.rent.owed = due - take;
      }
      if (take <= 0) { continue; }
      left -= take;
      rent.push(owed[i].before ? { building: owed[i].building, amount: take, before: true }
                               : { building: owed[i].building, amount: take });
    }
    var paid = n - left;
    // Then the weekly taxes owed to this hold, which are the court's at once (payTax).
    var taxed = hold === ROOM_BOARD ? 0 : payTax(hold, profileId, left);
    var d = dropboxOf(hold);
    if (taxed) {
      boxLog(hold, { act: 'tax', n: 0, who: profileId, whoName: who, by: profileId, byName: who,
                     what: 'Gold', count: taxed, note: 'into the court\'s coffer' });
      plog(who, '(profile ' + profileId + ') paid', taxed, 'gold of tax to', hold);
    }
    var taxLine = taxed ? ' ' + taxed + ' of it pays your tax.' : '';
    n -= taxed;
    if (!n) { return 'You put ' + taxed + ' gold in the box.' + taxLine; }
    var item = { n: d.next++, by: profileId, name: who, kind: 'gold', baseId: GOLD_ID, count: n,
                 what: 'Gold', at: Date.now() };
    if (rent.length) { item.rent = rent; }
    d.items.push(item);
    boxLog(hold, { act: 'in', n: item.n, who: profileId, whoName: who, by: profileId, byName: who,
                   what: 'Gold', count: n, note: paid ? paid + ' of it rent' : '' });
    plog(who, '(profile ' + profileId + ') put', n, 'gold in', hold + '\'s drop box', paid ? '(' + paid + ' of it rent)' : '');
    return 'You put ' + (n + taxed) + ' gold in the box.' + (paid ? ' ' + paid + ' of it pays your rent.' : '') + taxLine;
  }

  /*
    Something left for somebody: a Trading Company drop off for a person who
    was not there when it came. Only with a name on it, so the steward who
    hands it out knows whose it is. Worn things are not offered.
  */
  function boxLeave(hold, actorId, profileId, mark, count, forName) {
    var to = String(forName || '').trim().replace(/\s+/g, ' ');
    if (!to) { return 'Say who it is for.'; }
    if (to.length > BOX_FOR_CHARS) { return 'That name is too long.'; }
    var inv = null;
    try { inv = mp.get(actorId, 'inventory'); } catch (e) { return 'Your pack could not be read.'; }
    var entries = (inv && inv.entries) || [];
    var n = Math.floor(Number(count));
    if (!(n > 0)) { return 'You do not have that many.'; }
    if (stackAt(entries, mark, n) < 0) {
      return stackAt(entries, mark, 1) < 0 ? 'Your pack changed. Nothing was put in the box.' : 'You do not have that many.';
    }
    var toPid = 0;
    var social = g.__thornswoodSocial;
    if (social && social.findPerson) {
      var recipient = social.findPerson(to);
      if (recipient && recipient.actorId && String(characterName(recipient.actorId)).toLowerCase() === to.toLowerCase()) {
        toPid = profileOf(recipient.actorId);
      }
    }
    // Into the register only once the pack's take is saved (#4901): landBoxLeft.
    var r = packs.begin(actorId, function (list) {
      var at = stackAt(list, mark, n);
      if (at < 0) { return 'Your pack changed. Nothing was put in the box.'; }
      var it = list[at];
      var kept = JSON.parse(JSON.stringify(it));
      delete kept.worn; delete kept.wornLeft;
      kept.count = n;
      it.count = (Number(it.count) || 0) - n;
      if (it.count <= 0) { list.splice(at, 1); }
      var fee = goldCut(BOX_LEAVE_FEE, 'Leaving something costs ' + BOX_LEAVE_FEE + ' gold.')(list);
      if (typeof fee === 'string') { return fee; }
      return { entries: fee.entries, taken: [kept].concat(fee.taken) };
    }, 'box-left', { hold: hold, to: to, toPid: toPid, fee: BOX_LEAVE_FEE, who: characterName(actorId) });
    if (r.why) { return r.why; }
    return r.line || 'It goes in the box for ' + to + ' once your pack is saved, in a moment.';
  }

  /* Something left for somebody, once its take out of the pack is saved (#4901). */
  function landBoxLeft(row, landed) {
    var hold = row.data.hold, to = row.data.to, who = row.data.who;
    var profileId = row.human.profileId;
    var kept = JSON.parse(JSON.stringify(row.taken[0] || {}));
    var n = Number(kept.count) || 0;
    delete kept.count;
    var what = itemName(kept);
    if (!landed) {
      return 'Your pack was not saved with ' + what + ' out of it, so it is still in your pack and not in the box.';
    }
    var d = dropboxOf(hold);
    var item = { n: d.next++, by: profileId, name: who, kind: 'left', baseId: kept.baseId,
                 count: n, what: what, entry: kept, forName: to, forPid: Number(row.data.toPid) || 0, at: Date.now() };
    d.items.push(item);
    if (row.data.fee && hold !== ROOM_BOARD) funds[hold] = (Number(funds[hold]) || 0) + row.data.fee;
    boxLog(hold, { act: 'in', n: item.n, who: profileId, whoName: who, by: profileId, byName: who,
                   what: what, count: n, forName: to, forPid: item.forPid });
    plog(who, '(profile ' + profileId + ') left', n, what, 'for', to, 'in', hold + '\'s drop box');
    return 'You left ' + (n > 1 ? n + ' ' : '') + what + ' in the box for ' + to + '.';
  }

  /*
    What was on a market stall whose keeping ended (#3160), put in by the
    market stalls block rather than out of a pack. For its keeper, as if they
    had put it in themselves, so they take it back here like anything of
    theirs; with no keeper (their character was deleted) it is the hold's
    officers' to hand out. The receipt is kept on the row, so the same piece
    is never put in twice. Answers whether it is in the box and written.
  */
  function boxKeep(hold, entry, count, receipt, keeper, why) {
    var key = String(hold || '').toLowerCase();
    var n = Math.floor(Number(count));
    if (LEDGER_HOLDS.indexOf(key) < 0 || !(n > 0) || !entry || typeof receipt !== 'string' || !receipt) { return false; }
    var d = dropboxOf(key);
    for (var i = 0; i < d.items.length; i++) {
      if (d.items[i].receipt === receipt) { return true; }
    }
    var kept = JSON.parse(JSON.stringify(entry));
    delete kept.count; delete kept.worn; delete kept.wornLeft;
    var what = itemName(kept);
    var by = keeper ? (Number(keeper.profile) || 0) : 0;
    var name = keeper ? String(keeper.name || 'the stall\'s keeper') : 'A market stall';
    var item = { n: d.next++, by: by, name: name, kind: 'stall', baseId: Number(kept.baseId),
                 count: n, what: what, entry: kept, at: Date.now(), receipt: receipt };
    d.items.push(item);
    boxLog(key, { act: 'in', n: item.n, who: by, whoName: name, by: by, byName: name,
                  what: what, count: n, note: 'off a market stall: ' + String(why || '') });
    if (!save()) {
      d.items.pop();
      return false;
    }
    plog(n, what, 'off a market stall into', key + '\'s drop box:', String(why || ''));
    return true;
  }

  // Rent payments use a separate durable receipt journal. A retired box
  // row can be collected without making its receipt reusable.
  function boxStallRent(hold, amount, receipt) {
    var key = String(hold || '').toLowerCase();
    if (LEDGER_HOLDS.indexOf(key) < 0 || !Number.isSafeInteger(amount) || amount <= 0 || !/^stall-rent:[0-9a-f-]{36}$/.test(receipt)) { return false; }
    var d = dropboxOf(key);
    if (!d.stallRentReceipts) { d.stallRentReceipts = {}; }
    if (d.stallRentReceipts[receipt]) { return true; }
    var prior = JSON.parse(JSON.stringify(d));
    var item = { n: d.next++, by: 0, name: 'Market stall rent', kind: 'stall-rent', baseId: GOLD_ID, count: amount, what: 'Gold', at: Date.now(), receipt: receipt };
    d.items.push(item);
    d.stallRentReceipts[receipt] = true;
    boxLog(key, { act: 'in', n: item.n, who: 0, whoName: 'Market stall rent', by: 0, byName: 'Court', what: 'Gold', count: amount, note: 'Market stall rent' });
    if (!save(true)) { dropbox[key] = prior; return false; }
    return true;
  }

  /*
    Something out. What you put in yourself, or anything if you are one of
    this hold's officers. Your own gold back undoes the rent it paid; an
    officer taking it leaves the rent paid.
  */
  function boxTake(hold, actorId, profileId, num, count) {
    var d = dropboxOf(hold);
    var at = -1;
    for (var i = 0; i < d.items.length; i++) {
      if (Number(d.items[i].n) === Math.floor(Number(num))) { at = i; break; }
    }
    if (at < 0) { return 'That is not in the box.'; }
    var it = d.items[at];
    var own = Number(it.by) > 0 && Number(it.by) === Number(profileId);
    if (!boxAllowed(it, actorId, profileId, hold)) {
      return 'That is not yours to take.';
    }
    var have = Number(it.count) || 0;
    var n = (count === undefined || count === null || count === '') ? have : Math.floor(Number(count));
    if (!(n > 0) || n > have) { return 'There are not that many.'; }
    if (!own && !isStewardOf(profileId, hold) && !boxRecipient(it, actorId, profileId) && it.kind !== 'stall-rent') {
      var rentAvailable = (it.rent || []).reduce(function (sum, r) { return sum + (Number(r.amount) || 0); }, 0);
      if (count === undefined || count === null || count === '') n = rentAvailable;
      if (n <= 0 || n > rentAvailable) { return 'Only the rent gold is yours to collect.'; }
    }
    var beforeBox=JSON.parse(JSON.stringify(d)), beforeOwing=JSON.parse(JSON.stringify(owing)), beforeClaims={}, beforeArrears={};
    (it.rent||[]).forEach(function(row){
      if(claims[row.building])beforeClaims[row.building]=JSON.parse(JSON.stringify(claims[row.building]));
      beforeArrears[row.building]=Object.prototype.hasOwnProperty.call(arrears,row.building)?JSON.parse(JSON.stringify(arrears[row.building])):null;
    });
    // Owed to them in the register, with the row down by the same, in one
    // write; the pack takes it from there once its own save says so (#4258).
    var give = boxGold(it.baseId) ? { baseId: GOLD_ID }
                                             : JSON.parse(JSON.stringify(it.entry || { baseId: it.baseId }));
    give.count = n;
    if (!owe(profileId, give, '')) { return 'The server cannot tell who you are right now. Nothing was taken.'; }
    var back = 0;
    if (!own && Array.isArray(it.rent)) {
      var rentLeft = n;
      it.rent.forEach(function (r) { var part = Math.min(rentLeft, Number(r.amount) || 0); r.amount -= part; rentLeft -= part; });
      it.rent = it.rent.filter(function (r) { return r.amount > 0; });
    }
    if (own && Array.isArray(it.rent)) {
      /*
        The rent this gold paid, owed again, newest place first, never more
        than was taken, by whoever put it in. On the place itself while they
        still hold it with rent on it; on what they owe from before (#3893)
        when it paid that, or when the place has gone to somebody else since,
        so taking it back never lands it on the new holder. A place whose
        steward took the rent off while they held it owes nothing again.
      */
      var left = n;
      var payer = Number(it.by) || 0;
      for (var r = it.rent.length - 1; r >= 0 && left > 0; r--) {
        var row = it.rent[r];
        var amt = Math.min(left, Number(row.amount) || 0);
        var c = claims[row.building];
        var stillHolds = !!c && c.by === payer;
        if (amt > 0 && !row.before && stillHolds && c.rent) {
          c.rent.owed = (Number(c.rent.owed) || 0) + amt;
          back += amt;
        } else if (amt > 0 && (row.before || !stillHolds)) {
          arrearsAdd(row.building, payer, it.name, amt);
          back += amt;
        }
        row.amount = (Number(row.amount) || 0) - amt;
        left -= amt;
      }
      it.rent = it.rent.filter(function (x) { return (Number(x.amount) || 0) > 0; });
    }
    it.count = have - n;
    if (it.count <= 0) { d.items.splice(at, 1); }
    var who = characterName(actorId);
    boxLog(hold, { act: 'out', n: it.n, who: profileId, whoName: who, by: it.by, byName: it.name || '',
                   what: it.what || '', count: n, forName: it.forName || '', forPid: Number(it.forPid) || 0,
                   note: back ? back + ' of it rent, owed again' : '' });
    if(!save(true)){
      dropbox[hold]=beforeBox;owing=beforeOwing;
      Object.keys(beforeClaims).forEach(function(key){claims[key]=beforeClaims[key];});
      Object.keys(beforeArrears).forEach(function(key){if(beforeArrears[key]===null)delete arrears[key];else arrears[key]=beforeArrears[key];});
      return 'The box could not be saved. Nothing was taken.';
    }
    plog(who, '(profile ' + profileId + ') took', n, it.what, 'out of', hold + '\'s drop box, put in by', it.name,
         back ? '(' + back + ' rent owed again)' : '');
    return 'You took ' + (n > 1 ? n + ' ' : '') + (it.what || 'it') + ' out of the box.' +
           (back ? ' ' + back + ' gold of rent is owed again.' : '') +
           ' It goes into your pack once your pack is saved, in a moment.';
  }

  /* Take all shown: each row by itself, by the same rules as one, stopping at the first the box refuses. */
  function boxTakeAll(hold, actorId, profileId, list) {
    var rows = String(list || '').split(',').filter(function (n, at, all) { return /^\d+$/.test(n) && all.indexOf(n) === at; });
    if (!rows.length) { return 'Nothing was taken.'; }
    for (var i = 0; i < rows.length; i++) {
      var line = boxTake(hold, actorId, profileId, rows[i]);
      if (!/^You took /.test(line)) { return (i ? 'You took ' + i + ' of ' + rows.length + '. ' : '') + line; }
      if (rows.length === 1) { return line; }
    }
    return 'You took ' + rows.length + ' things out of the box. They go into your pack once your pack is saved, in a moment.';
  }

  /*
    A carriage or ferry fare: the leaving court's share and the arriving
    court's go into their coffers by themselves, and each fare is its own
    line in the drop box's record, under its driver. A ride that ends in the
    hold it left gives that court one share, and the other is deleted
    (Patrick, 20 Dec 2026, U12).

    THE FARE TAKES THROUGH packFirst (#5908). It used to come out of the
    pack with a plain inventory write and go into the box at once. The box
    is written now and the pack is saved with the character later, so a
    server that stopped between the two came back with the gold in the pack
    as it was saved and in the box too. Now the debit is written down first,
    the pack and its marker are written together, and the fare goes into the
    box only once the engine says the pack was saved without it (landFare).
    A pack that was not saved with the fare out of it keeps the gold, and
    nothing goes into the box.
  */
  function payFare(actorId, hold, amount, reason) {
    var key = String(hold || '').toLowerCase();
    var n = Number(amount);
    if (!Number.isInteger(n) || n <= 0) { return { why: 'There is no fare for that ride. Nothing was taken.' }; }
    var split = arguments[4], reaches = arguments[5], trip = arguments[6], driver = arguments[7];
    if (driver && (typeof driver.key !== 'string' || driver.key.length > 80 || !/^[a-z0-9-]+:[a-z0-9:-]+$/.test(driver.key) ||
        typeof driver.driver !== 'string' || !driver.driver || driver.driver.length > 100 ||
        typeof driver.route !== 'string' || driver.route.length > 180)) { return { why: 'The fare driver is invalid. Nothing was taken.' }; }
    if (split !== undefined && (!Array.isArray(split) || split.length !== 3 ||
        !split.every(function (v) { return Number.isInteger(v) && v >= 0 && v <= 100; }) ||
        split[0] + split[1] + split[2] !== 100 || LEDGER_HOLDS.indexOf(key) < 0 || LEDGER_HOLDS.indexOf(reaches) < 0))
      return { why: 'The fare split is invalid. Nothing was taken.' };
    if (trip && (!trip.board || typeof trip.board.cell!=='string' || !Array.isArray(trip.board.pos) ||
        trip.board.pos.length!==3 || trip.board.pos.some(function(v){return !Number.isFinite(v);}) ||
        typeof trip.from!=='string' || typeof trip.to!=='string' ||
        !Number.isSafeInteger(trip.durationMs) || trip.durationMs<1 || trip.durationMs>24*60*60000 ||
        (trip.deckMarker!=null && (typeof trip.deckMarker!=='string'||! /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(trip.deckMarker)))))
      return { why:'The journey is invalid. Nothing was taken.' };
    return packs.begin(actorId, goldCut(n, 'You do not have ' + n + ' gold in one purse. Nothing was taken.'), 'fare',
                       { hold: key, n: n, reason: String(reason || ''), split: split, reaches: reaches, trip: trip, driver: driver });
  }

  /* A fare into its hold's box, once its take out of the pack is saved (#5908). Says nothing to the rider. */
  function landFare(row, landed) {
    var key = row.data.hold, n = row.data.n, reason = row.data.reason;
    if (!landed) {
      plog('a fare of', n, 'gold was not saved out of profile', row.human.profileId + '\'s pack, so it stays there:', reason);
      return '';
    }
    if (row.data.trip) {
      var request=row.data.trip, now=Date.now(), at=now, marker=request.deckMarker, slot=0;
      // Independently paid fares join the same upcoming route departure.
      // This happens at durable settlement, so a retry cannot add a rider
      // twice or give an occupied seat to somebody else.
      if(marker&&Number.isInteger(request.deckCapacity)&&request.deckCapacity>0){
        var reserve=Object.values(rideJourneys).filter(t=>t.from===request.from&&t.to===request.to&&
          t.deckMarker&&t.at>now&&t.durationMs===request.durationMs);
        var group=reserve.find(t=>reserve.filter(r=>r.deckMarker===t.deckMarker).length<request.deckCapacity);
        if(group){
          at=group.at;marker=group.deckMarker;
          var occupied=reserve.filter(t=>t.deckMarker===marker).map(t=>t.deckSlot);
          while(occupied.indexOf(slot)>=0)slot++;
        }else at=now+5000;
      }
      rideJourneys[String(row.human.profileId)]=Object.assign({},request,{at:at,deckMarker:marker,deckSlot:slot,life:row.human.life,desc:row.human.desc});
    }
    var split = row.data.split;
    if (split) {
      var deleted=Math.floor(n*split[0]/100), leaving=Math.floor(n*split[1]/100);
      var reaching=n-deleted-leaving;
      if (split[2] === 0) {
        if (split[1]) leaving += reaching;
        else deleted += reaching;
        reaching = 0;
      }
      if (row.data.reaches === key) {
        deleted += reaching;
        reaching = 0;
      }
      if (leaving) credit(key,leaving);
      if (reaching) credit(row.data.reaches,reaching,true);
      plog(deleted,'gold removed as the fare share:',reason);
      return '';
    }
    credit(key,n);
    function credit(key, amount, landing) {
      if (LEDGER_HOLDS.indexOf(key) < 0) {
        plog(amount, 'gold of fare was paid and', key, 'has no court for it:', reason);
        return;
      }
      var d = dropboxOf(key), driver = row.data.driver;
      recordFare(d, driver, amount);
      boxLog(key, { act: 'in', n: 0, who: 0, whoName: 'A fare', by: 0, byName: 'Carriage and ferry fares',
                    what: 'Gold', count: amount, note: reason, fareDriver: driver });
      var route = driver ? driver.route : reason, ride = /ferry$/.test(reason) ? 'Ferry' : 'Carriage';
      courtCredit(key, amount, 'fare', landing ? ride + ' fare landing at ' + route.split(' to ').pop() : ride + ' fare, ' + route);
      plog(amount, 'gold of fare to the court of', key + ':', reason);
    }
    return '';
  }

  /*
    ------------------------------------------------------ A COURT'S GOLD

    What a hold takes in, for its court's Office page (docs/systems/offices.md,
    "The court's coffer"): its share of fares, its share of board fees, the
    cut of a stall's or a guild trader's sale, and the weekly taxes paid at
    the drop box. Every one is counted here, in the register, in the same
    write as the take that paid it.

    INTO THE CHEST. A court's coffer is one chest in the Jarl's hall, and the
    gold in it is real: it can be robbed. total is every coin the court was
    ever given here; the chest keeps, in the same save as its inventory, how
    many of those coins were put into it. The difference is what is still to
    go in, so a server that stops between the two puts in exactly what is
    missing, and a hold with no Jarl, or whose court chose no chest yet,
    keeps its gold until there is one (Patrick, U13).

    THE WEEKLY TAXES work the way rent does (Patrick, 21 Dec 2026): they add
    up as owed, by person, and are paid with gold put in the hold's drop box.
    Tax not paid stays owed, after the claim it was for ends too, and the
    court deals with it in play. The rates are the courts block's.

    courtBook: { holds: { <hold>: { total, rows, days, owed, chests } },
                 clocks: { 'b:<building>' or 'f:<profile>': { by, hold, since } },
                 receipts: { <id>: true } }
  */
  function loadCourtBook() {
    var raw = registerRead.doc && registerRead.doc.courtBook;
    var whole = function (n) { return Number.isSafeInteger(n) && n >= 0; };
    var part = function (v) { return v && typeof v === 'object' && !Array.isArray(v) ? v : {}; };
    var out = { holds: {}, clocks: {}, receipts: {} };
    raw = part(raw);
    Object.keys(part(raw.holds)).forEach(function (hold) {
      var c = part(raw.holds[hold]);
      if (!/^[a-z]{1,20}$/.test(hold) || !whole(c.total)) { plog('dropped a court\'s gold that does not read:', hold); return; }
      var row = out.holds[hold] = { total: c.total, rows: [], days: {}, owed: {}, chests: [] };
      if (Array.isArray(c.rows)) {
        row.rows = c.rows.filter(function (r) { return r && whole(r.at) && typeof r.what === 'string' && whole(r.gold); });
      }
      if (Array.isArray(c.chests)) { row.chests = c.chests.filter(function (d) { return typeof d === 'string' && d; }); }
      Object.keys(part(c.days)).forEach(function (d) {
        var day = part(c.days[d]);
        if (/^\d+$/.test(d) && whole(day.fare) && whole(day.fee) && whole(day.tax)) { row.days[d] = { fare: day.fare, fee: day.fee, tax: day.tax }; }
      });
      Object.keys(part(c.owed)).forEach(function (pid) {
        var o = part(c.owed[pid]);
        if (/^[1-9]\d*$/.test(pid) && whole(o.gold) && o.gold) { row.owed[pid] = { name: String(o.name || 'somebody'), gold: o.gold }; }
      });
    });
    Object.keys(part(raw.clocks)).forEach(function (key) {
      var c = part(raw.clocks[key]);
      if (whole(c.by) && c.by && whole(c.since) && typeof c.hold === 'string') { out.clocks[key] = { by: c.by, hold: c.hold, since: c.since }; }
    });
    Object.keys(part(raw.receipts)).forEach(function (id) { out.receipts[id] = true; });
    return out;
  }

  var COURT_POURED = 'thornswoodCourtPoured';
  var COURT_ROWS = 60;
  var DAY_MS = 86400000, WEEK_MS = 7 * DAY_MS;
  try {
    mp.makeProperty(COURT_POURED, { isVisibleByOwner: false, isVisibleByNeighbors: false, updateOwner: '', updateNeighbor: '' });
  } catch (e) { plog('could not make', COURT_POURED + ':', e); }

  function courtOf(hold) {
    if (!Object.prototype.hasOwnProperty.call(courtBook.holds, hold)) {
      courtBook.holds[hold] = { total: 0, rows: [], days: {}, owed: {}, chests: [] };
    }
    return courtBook.holds[hold];
  }

  /*
    Gold to a court: kind is 'fare', 'fee' or 'tax'. The caller saves it with
    whatever paid it. The same thing on the same day is one line of the
    history with its gold added up, so a busy road does not push the rest out.
  */
  function courtCredit(hold, amount, kind, what) {
    var c = courtOf(hold), at = Date.now(), day = Math.floor(at / DAY_MS);
    c.total += amount;
    var same = c.rows.filter(function (r) { return r.what === what && Math.floor(r.at / DAY_MS) === day; })[0];
    if (same) { c.rows.splice(c.rows.indexOf(same), 1); }
    c.rows.push({ at: at, what: what, gold: amount + (same ? same.gold : 0) });
    c.rows = c.rows.slice(-COURT_ROWS);
    var sums = c.days[day] || (c.days[day] = { fare: 0, fee: 0, tax: 0 });
    sums[kind] += amount;
    Object.keys(c.days).forEach(function (d) { if (Number(d) < day - 6) { delete c.days[d]; } });
  }

  /*
    The court's cut of a sale, from the block that holds the sale. receipt is
    that sale's own id: asked again after a stop, the same cut is not given
    twice. Once the sale's own register has let its row go, courtTaxDone lets
    the receipt go too.
  */
  function courtTax(hold, amount, what, receipt) {
    if (LEDGER_HOLDS.indexOf(hold) < 0 || !Number.isSafeInteger(amount) || amount <= 0 || typeof receipt !== 'string' || !receipt) { return false; }
    if (courtBook.receipts[receipt]) { return true; }
    var before = JSON.stringify(courtBook);
    courtBook.receipts[receipt] = true;
    courtCredit(hold, amount, 'tax', what);
    if (save(true)) { return true; }
    courtBook = JSON.parse(before);
    return false;
  }
  function courtTaxDone(receipt) {
    if (!courtBook.receipts[receipt]) { return; }
    delete courtBook.receipts[receipt];
    save();
  }

  /* How much of a court's gold its chests were given, or -1 when one of them cannot be read. */
  function courtPoured(hold) {
    var sum = 0;
    courtOf(hold).chests.forEach(function (desc) {
      var id = idOf(desc);
      if (!id || sum < 0) { sum = -1; return; }
      var row = mp.get(id, COURT_POURED);
      sum += (row && Number(row[hold])) || 0;
    });
    return sum;
  }

  /* What a court has waiting goes into its chest. */
  function courtPour(hold, desc) {
    if (!Object.prototype.hasOwnProperty.call(courtBook.holds, hold)) { return; }
    var c = courtBook.holds[hold];
    if (c.chests.indexOf(desc) < 0) {
      // On the list before the first coin, so a coin in it is always counted.
      c.chests.push(desc);
      if (!save(true)) { c.chests.pop(); return; }
    }
    var poured = courtPoured(hold), id = idOf(desc);
    if (poured < 0 || !id) { return; }
    var due = c.total - poured;
    if (due <= 0) { return; }
    var inv = mp.get(id, 'inventory'), entries = JSON.parse(JSON.stringify((inv && inv.entries) || []));
    var stack = entries.filter(function (e) { return Number(e.baseId) === GOLD_ID; })[0];
    if (stack) { stack.count += due; } else { entries.push({ baseId: GOLD_ID, count: due }); }
    var was = mp.get(id, COURT_POURED) || {};
    // Both on the one chest and in the one turn, so the engine saves them together.
    mp.set(id, COURT_POURED, Object.assign({}, was, { [hold]: (Number(was[hold]) || 0) + due }));
    try { mp.set(id, 'inventory', { entries: entries }); }
    catch (e) { mp.set(id, COURT_POURED, was); throw e; }
    plog(due, 'gold into the coffer of', HOLD_TOWN[hold]);
  }

  /* For the court's page: what waits for a chest, the last seven days by kind, the history, and who owes tax. */
  function courtMoney(hold) {
    var c = courtBook.holds[hold] || { total: 0, rows: [], days: {}, owed: {}, chests: [] };
    var first = Math.floor(Date.now() / DAY_MS) - 6, sums = { fare: 0, fee: 0, tax: 0 };
    Object.keys(c.days).forEach(function (d) {
      if (Number(d) >= first) { sums.fare += c.days[d].fare; sums.fee += c.days[d].fee; sums.tax += c.days[d].tax; }
    });
    var poured = c.chests.length ? courtPoured(hold) : 0;
    return { waiting: poured < 0 ? 0 : Math.max(0, c.total - poured), week: sums,
      rows: c.rows.map(function (r) { return { at: r.at, what: r.what, gold: r.gold }; }),
      owed: Object.keys(c.owed).map(function (pid) { return { name: c.owed[pid].name, gold: c.owed[pid].gold }; })
        .sort(function (a, b) { return b.gold - a.gold; }) };
  }

  /*
    The weeks up to now, for every claimed building and farm, each at the
    rate its hold has now. A palace and a city gate are the court's own and
    owe nothing. The clock starts when the claim is first seen and starts
    again for a new holder.
  */
  function countTaxes() {
    var courts = g.__thornswoodCourts;
    if (!courts) { return; }
    var at = Date.now(), seen = {}, changed = false;
    var count = function (key, by, name, hold, kind) {
      seen[key] = true;
      var c = courtBook.clocks[key];
      if (!c || c.by !== by || c.hold !== hold) {
        courtBook.clocks[key] = { by: by, hold: hold, since: at };
        changed = true;
        return;
      }
      var weeks = Math.floor((at - c.since) / WEEK_MS);
      if (weeks <= 0) { return; }
      c.since += weeks * WEEK_MS;
      changed = true;
      var rate = courts.rate(hold, kind);
      if (!(rate > 0)) { return; }
      var owed = courtOf(hold).owed, had = owed[by] ? owed[by].gold : 0;
      owed[by] = { name: name, gold: had + weeks * rate };
      plog(name, '(profile ' + by + ') owes', weeks * rate, 'more gold of tax to', hold, 'for', key);
    };
    Object.keys(claims).forEach(function (building) {
      if (isStewardsClaim(building)) { return; }
      var held = holderOf(building), hold = holdOfBuilding(building);
      if (held && hold) { count('b:' + building, held.by, held.name, hold, 'building'); }
    });
    g.__thornswoodFarming.farms().forEach(function (farm) {
      var hold = g.__thornswoodEconomy.holdOfPlace(farm.cell, [farm.x, farm.y, 0]);
      if (hold) { count('f:' + farm.pid, farm.pid, farm.name, hold, 'farm'); }
    });
    Object.keys(courtBook.clocks).forEach(function (key) {
      if (!seen[key]) { delete courtBook.clocks[key]; changed = true; }
    });
    if (changed) { save(); }
  }

  /* A weekly tax that was nothing is something now: its first week starts here. */
  function taxStarts(hold, kind) {
    var at = Date.now(), mark = kind === 'farm' ? 'f:' : 'b:';
    Object.keys(courtBook.clocks).forEach(function (key) {
      if (key.indexOf(mark) === 0 && courtBook.clocks[key].hold === hold) { courtBook.clocks[key].since = at; }
    });
    save();
  }

  /* What a building, or a farm in a hold, is taxed a week now. */
  function taxOn(building, farmHold) {
    var courts = g.__thornswoodCourts;
    if (!courts || (building && isStewardsClaim(building))) { return 0; }
    return building ? courts.rate(holdOfBuilding(building), 'building') : courts.rate(farmHold, 'farm');
  }

  function taxOwedBy(profileId, hold) {
    var c = courtBook.holds[hold], row = c && c.owed[Number(profileId)];
    return row ? row.gold : 0;
  }
  /* What somebody owes, hold by hold, for their Claims page. */
  function taxesOf(profileId) {
    return Object.keys(courtBook.holds).filter(function (hold) { return taxOwedBy(profileId, hold) > 0; }).map(function (hold) {
      return { hold: hold, where: HOLD_TOWN[hold], owed: taxOwedBy(profileId, hold) };
    });
  }
  /* Up to this much gold off what they owe this hold, to its court. Answers how much. */
  function payTax(hold, profileId, gold) {
    countTaxes();
    var paid = Math.min(gold, taxOwedBy(profileId, hold));
    if (!(paid > 0)) { return 0; }
    var owed = courtOf(hold).owed, row = owed[profileId];
    row.gold -= paid;
    if (!row.gold) { delete owed[profileId]; }
    courtCredit(hold, paid, 'tax', 'Weekly tax, ' + row.name);
    return paid;
  }

  /*
    Trade ship cargo nobody collected (#511, Patrick 22 Oct 2026: B). After
    the staff list's days at the dock it comes off the ship into this hold's
    box under the recipient's name, put in by the ship rather than a person,
    so the steward or another of the hold's officers hands it out, as with
    anything left for somebody. Answers the box row's number, or 0 when it
    is not in the box (and then nothing in the box changed).
  */
  function boxShipped(hold, entry, forName, fromName, forPid) {
    var key = String(hold || '').toLowerCase();
    var to = String(forName || '').trim().replace(/\s+/g, ' ');
    var n = Number(entry && entry.count);
    if (LEDGER_HOLDS.indexOf(key) < 0 || !to || to.length > BOX_FOR_CHARS) { return 0; }
    if (!Number.isInteger(n) || n <= 0 || Number(entry.baseId) === GOLD_ID) { return 0; }
    var kept = JSON.parse(JSON.stringify(entry));
    delete kept.count; delete kept.worn; delete kept.wornLeft;
    var d = dropboxOf(key);
    var name = String(fromName || 'A trade ship');
    var what = itemName(kept);
    var item = { n: d.next++, by: 0, name: name, kind: 'shipped', baseId: Number(kept.baseId),
                 count: n, what: what, entry: kept, forName: to, forPid: Number(forPid) || 0, at: Date.now() };
    var logWas = d.log.slice();
    d.items.push(item);
    boxLog(key, { act: 'in', n: item.n, who: 0, whoName: name, by: 0, byName: name,
                  what: what, count: n, forName: to, forPid: item.forPid, note: 'Not collected from the ship' });
    if (!save()) {
      d.items.splice(d.items.indexOf(item), 1);
      d.log = logWas;
      d.next = item.n;
      return 0;
    }
    plog(n, what, 'nobody collected from a trade ship went into', key + '\'s drop box');
    return item.n;
  }

  /*
    /dropbox open                         what E on the box sends
    /dropbox gold <amount>                Put in
    /dropbox leave <mark> <count> <name>  Leave it for somebody
    /dropbox take <n> [count]             Take out
    /dropbox all <n,n,n>                  Take all shown, the rows the page was showing
    /dropbox records                      an officer's Records
    Every one answers by drawing the panel again, with what happened in it.
  */
  function dropboxCmd(parts, actorId, profileId, toProfile) {
    var sub = (parts && parts.length > 1) ? String(parts[1]).trim().toLowerCase() : 'open';
    // Optional correlation metadata for Put in, never a transaction key or
    // authority. Old callers omit it; no other action can acknowledge it.
    var goldRequest = sub === 'gold' && parts && typeof parts[3] === 'string' &&
      /^[a-zA-Z0-9-]{1,80}$/.test(parts[3]) ? parts[3] : '';
    var refresh = sub === 'refresh';
    var hold = boardHere(actorId);
    if (!hold) {
      if (refresh) { showBox(actorId, { open: false, refresh: true }); return true; }
      toProfile(profileId, 'Stand at a hold\'s notice board to use its drop box.');
      if (goldRequest) { showBox(actorId, { open: false, goldRequest: goldRequest }); }
      return true;
    }
    var said = '';
    var records = false;
    if (sub === 'gold') {
      said = boxPutGold(hold, actorId, profileId, parts[2]);
    } else if (sub === 'leave') {
      said = boxLeave(hold, actorId, profileId, parts[2], parts[3], (parts.slice(4) || []).join(' '));
    } else if (sub === 'take') {
      said = boxTake(hold, actorId, profileId, parts[2], parts[3]);
    } else if (sub === 'all') {
      said = boxTakeAll(hold, actorId, profileId, parts[2]);
    } else if (sub === 'letter') {
      var letterAt = Number(parts[2]) - 1;
      var letter = (notices[hold] || [])[letterAt];
      if (!Number.isInteger(letterAt) || !letter || !letter.letter || letter.parcel || letter.down || letter.taken || Number(letter.toPid) !== Number(profileId)) {
        said = 'That sealed letter is not available to you.';
      } else {
        var sender = Number(letter.by) || 0;
        var refund = Math.floor(Number(letter.pay) || 0);
        var priorOwing = JSON.parse(JSON.stringify(owing)), before = JSON.parse(JSON.stringify(letter)), priorFunds = Number(funds[hold]) || 0;
        if (refund && (!sender || priorFunds < refund || !owe(sender, { baseId: GOLD_ID, count: refund }, 'Your unneeded delivery pay was returned.'))) {
          said = 'The letter could not be collected right now.';
        } else {
          funds[hold] = priorFunds - refund;
          letter.pay = 0; letter.delivered = Date.now(); letter.deliveredTo = profileId; letter.down = letter.delivered; letter.downBy = profileId;
          if (!save(true)) { owing = priorOwing; funds[hold] = priorFunds; (notices[hold] || [])[letterAt] = before; said = 'The letter could not be saved as collected.'; }
          else { toProfile(profileId, 'A letter from ' + letter.name + ':\n' + letter.text); said = 'Letter collected.'; }
        }
      }
    } else if (refresh) {
      records = parts[2] === 'records' && isStewardOf(profileId, hold);
    } else if (sub === 'records') {
      records = isStewardOf(profileId, hold);
      if (!records) { said = 'Only this hold\'s Steward keeps the records.'; }
    } else if (sub !== 'open') {
      said = 'The box does not know that.';
    }
    var view = boxView(actorId, profileId, hold, said, records);
    if (goldRequest) { view.goldRequest = goldRequest; }
    if (refresh) { view.refresh = true; }
    showBox(actorId, view);
    return true;
  }

  /*
    ------------------------------------------------------------------- rent

    A rented property is the same claim with an amount and a clock. The server
    owns everybody's pack, so it could take the rent by force; it does not, and
    that is deliberate. Patrick: rent is handed to a steward in person or put
    in the box. Both are acts by a person. What the server does is COUNT, and
    let the ordinary lapse do the rest.
  */
  function rentDue() {
    var out = [];
    for (var b in claims) {
      if (!Object.prototype.hasOwnProperty.call(claims, b) || nobodysPlace(b)) { continue; }
      if (countRent(claims[b], Date.now())) { out.push(b); }
    }
    if (out.length) { save(); }
    return out;
  }

  /*
    The rent on one claim, counted in whole periods up to a time, and never
    past the moment it lapses (#3950): a claim nobody has gone into for the
    lapse days is no longer held, so a week after that is owed by nobody,
    even before anything reads the claim and drops it. Says whether it
    counted a period.
  */
  function countRent(c, upTo) {
    if (!c || !c.rent) { return false; }
    var days = lapseDays();
    var end = Number(upTo) || Date.now();
    if (days > 0) { end = Math.min(end, lapsesAt(c)); }
    var every = Number(c.rent.everyDays) || 7;
    var since = Number(c.rent.since) || Number(c.at) || Date.now();
    var periods = Math.floor((end - since) / (every * 86400000));
    if (periods <= 0) { return false; }
    c.rent.owed = (Number(c.rent.owed) || 0) + periods * (Number(c.rent.amount) || 0);
    c.rent.since = since + periods * every * 86400000;
    return true;
  }

  /*
    A CLAIM ENDING DOES NOT END A DEBT. Whatever its holder owed, counted up
    to the moment it ends, stays theirs in arrears: when the deed goes to
    somebody else (#3893, Patrick, 27 Oct), and when a steward evicts or the
    claim lapses (#3950, Patrick, 27 Oct, A). The steward sees it at that
    door, the holder on their property page, and the box or Rent paid pays it.
  */
  function keepOwed(building, c, upTo) {
    if (!c || !c.rent) { return; }
    countRent(c, upTo);
    if ((Number(c.rent.owed) || 0) > 0) { arrearsAdd(building, c.by, c.name, c.rent.owed); }
  }

  // What this person owes, place by place: from before (#3893) first, then what they hold.
  function rentOwedBy(profileId) {
    rentDue();
    var out = [];
    for (var a in arrears) {
      if (Object.prototype.hasOwnProperty.call(arrears, a) && arrearsRow(a, profileId)) {
        out.push({ building: a, before: true });
      }
    }
    for (var b in claims) {
      if (!Object.prototype.hasOwnProperty.call(claims, b)) { continue; }
      var c = claims[b];
      if (c && c.by === profileId && c.rent && (Number(c.rent.owed) || 0) > 0) {
        out.push({ building: b, before: false });
      }
    }
    return out;
  }

  /*
    Who owes rent on this building, one row a person, for the steward at its
    door: the holder for what is owed now, and anybody who held it before
    for what they still owe from then (#3893). A holder who also owes from
    an earlier time here is one row with both together.
  */
  function rentOwing(building,settled,viewer) {
    if(!settled) rentDue();
    var out = [];
    var held = holderOf(building);
    if (held && held.rent && (Number(held.rent.owed) || 0) > 0) {
      out.push({ pid: held.by, name: held.name, owed: Number(held.rent.owed) || 0, holds: true });
    }
    var list = Object.prototype.hasOwnProperty.call(arrears, building) ? arrears[building] : [];
    for (var i = 0; i < list.length; i++) {
      var mineToo = out.filter(function (x) { return x.pid === list[i].by; })[0];
      if (mineToo) { mineToo.owed += list[i].owed; continue; }
      out.push({ pid: list[i].by, name: list[i].name, owed: list[i].owed, holds: !!held && held.by === list[i].by });
    }
    if (viewer) out.forEach(function (row) { row.mine = ownRent(viewer, row.pid); });
    return out;
  }

  /*
    RENT HANDED TO A STEWARD IN PERSON (#3895, Patrick, 27 Oct: A, a Rent
    paid button). The gold changes hands between two people, as the rent
    comment above says it does; the steward then presses Rent paid beside
    the tenant on the Office tab, and this counts it. What they owe from
    before goes first, then what is owed now. It never moves the rent clock
    (#3891): the next rent falls due when it would have. It goes in the
    building's hold's drop box record beside the box's own payments, and a
    press by staff goes in the staff log as well.
  */
  function rentPaid(parts, actorId, profileId, toProfile, building, held, asStaff) {
    var pid = Math.floor(Number(parts[2])) || 0;
    var n = Number(parts[3]);
    if (!(pid > 0)) {
      toProfile(profileId, 'Say who paid.');
      return true;
    }
    if (!(n > 0) || Math.floor(n) !== n) {
      toProfile(profileId, 'Say how much gold was paid, as a whole number above 0.');
      return true;
    }
    var row = rentOwing(building).filter(function (x) { return x.pid === pid; })[0];
    if (!row) {
      toProfile(profileId, 'Nobody by that name owes rent on ' + nameOf(building) + '.');
      return true;
    }
    if (ownRent(profileId, pid)) {
      toProfile(profileId, 'That rent is yours to pay, so somebody else marks it paid: the hold\'s Steward or Jarl, ' +
                'or staff. Nothing changed.');
      return true;
    }
    if (n > row.owed) {
      toProfile(profileId, row.name + ' owes ' + row.owed + ' gold on ' + nameOf(building) + ', not ' + n + '.');
      return true;
    }
    var left = n - arrearsPay(building, pid, n);
    if (left > 0 && held && held.by === pid && held.rent) {
      held.rent.owed = Math.max(0, (Number(held.rent.owed) || 0) - left);
    }
    var steward = personName(actorId);
    var hold = holdOfBuilding(building);
    if (hold && LEDGER_HOLDS.indexOf(hold) !== -1) {
      boxLog(hold, { act: 'rent', who: profileId, whoName: steward, by: pid, byName: row.name,
                     what: 'Gold', count: n, note: 'rent on ' + nameOf(building) + ', handed over in person' });
    }
    save();
    if (asStaff) {
      staffRecord('rentpaid', actorId, profileId, building, { by: pid, name: row.name },
                  n + ' gold of rent handed over in person, on ' + settleWhere(building));
    } else {
      plog(steward, '(profile ' + profileId + ') marked', n, 'gold of rent paid by', row.name,
           '(profile ' + pid + ') on', nameOf(building));
    }
    var still = row.owed - n;
    toProfile(profileId, (asStaff ? 'As staff: ' : '') + row.name + ' paid ' + n + ' gold of rent on ' +
              nameOf(building) + '. ' + (still > 0 ? still + ' is still owed.' : 'Nothing is owed now.') +
              (asStaff ? ' It is in the staff log.' : ''));
    redrawPanel(actorId);
    return true;
  }

  /*
    /rent                 what this place costs, and what is owed on it
    /rent 50              a steward sets it, per week
    /rent -               a steward waives it
    /rent paid <pid> <n>  a steward was handed n gold of it in person (#3895)

    Sent by Set rent, No rent and Rent paid on the Office tab of the Esc menu (#1638),
    never typed; the page shows a steward what is owed at the door they just
    opened. See officeView. Only a steward of the building's hold sets or
    waives it (#2551, notStewardHere), or staff at any building, logged for
    staff (settleAs); anybody at the door reads it.
  */
  var OFFICE_AT_DOOR = 'Open the door of the building, then press the button on Places, under Office in the Esc menu, within a minute.';

  function rentCmd(parts, actorId, profileId, toProfile, cmd) {
    var building = here(actorId), reason='', remoteStaff=false;
    if (parts[1]==='building') {
      // One picked from the list: the Steward's Places page, or staff's Rents page, which always gives a reason.
      var tail=parts.slice(3), by=settledByName(profileId,parts[2]);
      reason=tail[0]==='paid'?'':tail.slice(1).join(' ').trim().slice(0,300);
      remoteStaff=by==='staff'||(!!reason&&isStaffHere(profileId));
      if (!by) {
        toProfile(profileId,'Only its hold\'s Steward or staff may settle that building.'); return true;
      }
      if(remoteStaff){
        var proof=g.__thornswoodStaff;
        var unproven=!proof||!proof.unproven?'Staff proof is unavailable.':proof.unproven(cmd,profileId);
        if(unproven){toProfile(profileId,unproven);return true;}
        if(tail[0]!=='paid'&&!reason) {toProfile(profileId,'Say why the rent is being changed.'); return true;}
      }
      building=parts[2];
      parts=[parts[0]].concat(tail[0]==='paid'?tail:[tail[0]]);
    }
    if (!building) {
      toProfile(profileId, OFFICE_AT_DOOR);
      return true;
    }
    var held = holderOf(building);
    var arg = (parts && parts.length > 1) ? String(parts[1]).trim() : '';

    if (!arg) {
      rentDue();
      // And what the one asking still owes here from when they held it (#3893).
      var mineBefore = arrearsRow(building, profileId);
      var beforeLine = mineBefore ? ' You still owe ' + mineBefore.owed + ' gold of rent here from when you held it.' : '';
      if (!held || !held.rent) {
        toProfile(profileId, nameOf(building) + ' has no rent on it.' + beforeLine);
        return true;
      }
      toProfile(profileId, nameOf(building) + ': ' + held.rent.amount + ' gold every ' +
                (held.rent.everyDays || 7) + ' days, ' +
                (Number(held.rent.owed) || 0) + ' owed.' + beforeLine);
      return true;
    }

    // A steward, or staff at any door (#2551, settleAs).
    if (!isSteward(profileId) && !isStaffHere(profileId)) {
      toProfile(profileId, 'Only a steward sets rent.');
      return true;
    }
    var how = settleAs(profileId, building, cmd);
    if (!how.as) {
      toProfile(profileId, how.why);
      return true;
    }
    var asStaff = how.as === 'staff' || remoteStaff;
    // Somebody who held it before may still owe on it while nobody holds it (#3893).
    if (arg.toLowerCase() === 'paid') {
      return rentPaid(parts, actorId, profileId, toProfile, building, held, asStaff);
    }
    if (!held) {
      toProfile(profileId, 'Nobody holds ' + nameOf(building) + ', so there is nobody to pay.');
      return true;
    }
    if (ownRent(profileId, held.by)) {
      toProfile(profileId, 'You hold ' + nameOf(building) + ', so somebody else sets its rent: the hold\'s Steward ' +
                'or Jarl, or staff. Nothing changed.');
      return true;
    }
    if (arg === '-') {
      // Taking the rent off ends what falls due from now on, not what is owed
      // already: that stays the holder's in arrears, counted up to now, the
      // same way an eviction or a lapse leaves it (#3950, #10986).
      keepOwed(building, held, Date.now());
      delete held.rent;
      save();
      if (asStaff) {
        staffRecord('norent', actorId, profileId, building, held, settleWhere(building)+(reason?' — '+reason:''));
      } else {
        plog('a steward waived the rent on', nameOf(building));
      }
      toProfile(profileId, (asStaff ? 'As staff: no' : 'No') + ' rent on ' + nameOf(building) + ' now.' +
                (asStaff ? ' It is in the staff log.' : ''));
      redrawPanel(actorId);
      return true;
    }
    var amount = Number(arg) || 0;
    if (!Number.isSafeInteger(amount) || amount <= 0) {
      toProfile(profileId, 'The rent is a number of gold above 0.');
      return true;
    }
    /*
      A new amount on a place that already pays rent changes what the next
      periods cost and nothing else: what is owed, counted up to now at the
      old amount, stays owed, and the clock goes on (#3895). Setting it again
      used to write owed 0 and a new clock, which was the only way a steward
      could clear rent handed to them in person; that is Rent paid now.
    */
    if (held.rent) {
      rentDue();
      held.rent.amount = amount;
      held.rent.everyDays = 7;
    } else {
      held.rent = { amount: amount, everyDays: 7, owed: 0, since: Date.now() };
    }
    save();
    if (asStaff) {
      staffRecord('rent', actorId, profileId, building, held, amount + ' gold every 7 days on ' + settleWhere(building)+(reason?' — '+reason:''));
    } else {
      plog('a steward set the rent on', nameOf(building), 'to', amount);
    }
    toProfile(profileId, (asStaff ? 'As staff: ' : '') + nameOf(building) + ' pays ' + amount + ' gold every 7 days now.' +
              (asStaff ? ' It is in the staff log.' : ''));
    redrawPanel(actorId);
    return true;
  }

  /*
    ----------------------------------------------------------------- upkeep

    A HELD PLACE IS KEPT UP EVERY WEEK, IN GOODS OR LABOUR (#4564). Patrick,
    22 Oct: upkeep is weekly, and missing it does not take the claim away
    but brings a penalty, the way an unkept home falls into disrepair. His
    answers of 13 Nov say what it is and what it costs: the same for every
    building, 2 Firewood out of the pack or one minute of mending inside it,
    and while a week is missed its beds rest everybody at 50 an hour, the
    holder too, instead of the holder's 80. Locks, chests, the claim, the
    lapse and the rent are untouched by it. Rent is gold a steward asks for;
    upkeep is the place itself, and nobody is owed it.

    THE CLOCK IS ONE TIME ON THE CLAIM, upkeep.until: the place is kept up
    until then. A claim or a steward's grant starts a week of it. Meeting the
    upkeep adds a week from that time, or from now when the week was missed,
    so missed weeks are not owed and paying early keeps the same weekday. It
    asks for the next week only in the last UPKEEP_ASK_DAYS before it falls
    due, or once it has; until then there is nothing to meet. A deed that
    changes hands keeps the time, so handing a place in disrepair to another
    character does not mend it.

    WHERE IT IS MET. Inside the place, by its holder, from the property page
    of K: Keep it up with 2 Firewood, or Mend for a minute. The wood leaves
    the pack the way every take out of a pack does (#4901): the debit is
    written first, the pack and its marker together, and the week is counted
    only once the engine says the pack was saved without the wood
    (landUpkeep). The mending is a minute spent inside: leaving the building,
    leaving the world or the place changing hands before the minute is up
    ends it with nothing counted, and starting again starts the minute again.
    A mending is not written to the register, so a restart ends it the same
    way, and nothing was counted.

    THE BEDS ASK upkeepMissed (bedVerdict), on every lie down and every bed
    tick, so the rate changes under somebody already asleep when the week
    falls due or is met.
  */
  var UPKEEP_WEEK_MS = 7 * 86400000;
  // INVENTED: three days is a weekend and a day either side, for somebody who plays once a week.
  var UPKEEP_ASK_DAYS = 3;
  var UPKEEP_WOOD = '6f993:Skyrim.esm';   // Firewood, the record game/data/items.json names
  var UPKEEP_WOOD_COUNT = 2;
  var UPKEEP_MEND_MS = 60000;
  var UPKEEP_EVERY_MS = 5000;
  if (!g.__thornswoodUpkeepState) { g.__thornswoodUpkeepState = { mending: {}, told: {} }; }
  var upkeepState = g.__thornswoodUpkeepState;

  /* The time a claim is kept up until: its own, or the week from when it was made. */
  function upkeepUntil(c) {
    if (c && c.upkeep && Number(c.upkeep.until) > 0) { return Number(c.upkeep.until); }
    return (Number(c && c.at) || Date.now()) + UPKEEP_WEEK_MS;
  }

  /* A week missed: the place is in disrepair until it is met. */
  function upkeepMissed(c) {
    return !!c && Date.now() >= upkeepUntil(c);
  }

  /* The place is asking for its next week: it falls due within UPKEEP_ASK_DAYS, or has. */
  function upkeepAsks(c) {
    return !!c && (upkeepUntil(c) - Date.now()) <= UPKEEP_ASK_DAYS * 86400000;
  }

  /* The week met, on the claim, from its time or from now when it was missed. */
  function upkeepMet(c) {
    c.upkeep = { until: Math.max(upkeepUntil(c), Date.now()) + UPKEEP_WEEK_MS };
    return c.upkeep.until;
  }

  /* A time the way a person reads it: how many days and hours from now. */
  function upkeepSpan(ms) {
    var h = Math.max(0, Math.round(ms / 3600000));
    if (h < 1) { return 'less than an hour'; }
    if (h < 24) { return h + (h === 1 ? ' hour' : ' hours'); }
    var d = Math.round(h / 24);
    return d + (d === 1 ? ' day' : ' days');
  }
  function upkeepIn(ms) {
    return ms < 3600000 ? 'within the hour' : 'in ' + upkeepSpan(ms);
  }

  /*
    What the property page of K is told about a place's upkeep, for its
    holder. Whole hours left and not a clock, so the page is drawn again
    once an hour at most for it (NOTHING REDRAWS FOR NOTHING, in the panel).
  */
  function upkeepOf(building) {
    var c = holderOf(building);
    if (!c) { return null; }
    var m = bedHas(upkeepState.mending, String(c.by)) ? upkeepState.mending[String(c.by)] : null;
    return { missed: upkeepMissed(c), asks: upkeepAsks(c),
             hours: Math.max(0, Math.floor((upkeepUntil(c) - Date.now()) / 3600000)),
             wood: UPKEEP_WOOD_COUNT, mendSeconds: UPKEEP_MEND_MS / 1000,
             mending: !!(m && m.building === building) };
  }

  /* A sentence about a place's upkeep, for its holder at the door and on /upkeep. */
  function upkeepLine(building, c) {
    var name = nameOf(building);
    if (upkeepMissed(c)) {
      return name + ' has fallen into disrepair: its upkeep was not met, so its beds rest you at 50 instead of 80 ' +
             'until it is. Inside, Keep it up on the property page of K takes ' + UPKEEP_WOOD_COUNT +
             ' Firewood, or Mend takes a minute of work.';
    }
    if (upkeepAsks(c)) {
      return name + '\'s upkeep for the week falls due ' + upkeepIn(upkeepUntil(c) - Date.now()) +
             '. Inside, Keep it up on the property page of K takes ' + UPKEEP_WOOD_COUNT +
             ' Firewood, or Mend takes a minute of work.';
    }
    return name + ' is kept up for ' + upkeepSpan(upkeepUntil(c) - Date.now()) + ' more.';
  }

  /*
    The holder at one of their own doors is told once an hour at most while
    the place asks for its upkeep or has fallen into disrepair. A door is
    opened many times and a line each time would be noise.
  */
  function upkeepAtDoor(actorId, building, held) {
    if (!held || !upkeepAsks(held)) { return; }
    var key = String(held.by) + ':' + building;
    var last = Number(upkeepState.told[key]) || 0;
    if (Date.now() - last < 3600000) { return; }
    upkeepState.told[key] = Date.now();
    var line = upkeepLine(building, held);
    try { notify(actorId, line); } catch (e) { plog('could not show the upkeep line:', e); }
    try { say(actorId, line); } catch (e2) { plog('could not say the upkeep line:', e2); }
  }

  /* The building this person stands inside and holds, or the refusal. */
  function upkeepWhere(actorId, profileId, building) {
    var cell = '';
    try { cell = String(mp.get(actorId, 'worldOrCellDesc') || ''); } catch (e) { cell = ''; }
    var b = String(building || '') || cell;
    var held = (b && isBuilding(b)) ? holderOf(b) : null;
    if (!held || !profileId || held.by !== profileId) {
      return { why: (b && isBuilding(b)) ? 'Only whoever holds ' + nameOf(b) + ' keeps it up.'
                                         : 'That is not a building you hold.' };
    }
    if (cell !== b) { return { why: 'Go inside ' + nameOf(b) + ' to keep it up.' }; }
    if (!upkeepAsks(held)) { return { why: upkeepLine(b, held) + ' There is nothing to meet yet.' }; }
    return { building: b, held: held };
  }

  /*
    /upkeep wood <building>, /upkeep mend <building>, from the property page
    of K (Keep it up and Mend), never typed. A bare /upkeep says where the
    place you stand in is.
  */
  function upkeepCmd(parts, actorId, profileId, toProfile) {
    var how = String((parts && parts[1]) || '').toLowerCase();
    var building = (parts && parts.length > 2) ? parts.slice(2).join(' ') : '';
    if (how !== 'wood' && how !== 'mend') {
      var cell = '';
      try { cell = String(mp.get(actorId, 'worldOrCellDesc') || ''); } catch (e) { cell = ''; }
      var c = isBuilding(cell) ? holderOf(cell) : null;
      toProfile(profileId, c && c.by === profileId ? upkeepLine(cell, c)
                                                    : 'Stand inside a building you hold to see its upkeep.');
      return true;
    }
    var w = upkeepWhere(actorId, profileId, building);
    if (w.why) { toProfile(profileId, w.why); redrawPanel(actorId); return true; }
    if (how === 'mend') {
      upkeepState.mending[String(profileId)] = { building: w.building, actor: actorId, at: Date.now() };
      plog(w.held.name, 'began mending', nameOf(w.building));
      toProfile(profileId, 'You set to mending ' + nameOf(w.building) + '. Stay inside for a minute and the week is kept up.');
      redrawPanel(actorId);
      return true;
    }
    var woodId = idOf(UPKEEP_WOOD);
    var r = packs.begin(actorId, function (entries) {
      var have = 0;
      for (var i = 0; i < entries.length; i++) {
        if (entries[i] && entries[i].baseId === woodId) { have += Number(entries[i].count) || 0; }
      }
      if (have < UPKEEP_WOOD_COUNT) {
        return 'Keeping ' + nameOf(w.building) + ' up takes ' + UPKEEP_WOOD_COUNT + ' Firewood, and you have ' +
               (have ? have : 'none') + '. A woodwright splits it at a chopping block, or Mend takes a minute of work instead.';
      }
      var left = UPKEEP_WOOD_COUNT;
      for (var j = entries.length - 1; j >= 0 && left > 0; j--) {
        var e = entries[j];
        if (!e || e.baseId !== woodId) { continue; }
        var take = Math.min(left, Number(e.count) || 0);
        e.count = (Number(e.count) || 0) - take;
        left -= take;
        if (e.count <= 0) { entries.splice(j, 1); }
      }
      return { entries: entries, taken: [{ baseId: woodId, count: UPKEEP_WOOD_COUNT }] };
    }, 'upkeep', { building: w.building });
    if (r.why) { toProfile(profileId, r.why); redrawPanel(actorId); return true; }
    toProfile(profileId, r.line || ('The ' + UPKEEP_WOOD_COUNT + ' Firewood go into keeping ' + nameOf(w.building) +
                                    ' up once your pack is saved, in a moment.'));
    redrawPanel(actorId);
    return true;
  }

  /* The wood is out of the pack and saved (#4901): the week is met. Answers the holder's line. */
  function landUpkeep(row, landed) {
    var building = String(row.data.building || '');
    if (!landed) {
      return 'Your pack was not saved without the Firewood, so it is still in your pack and ' + nameOf(building) +
             '\'s upkeep is not met.';
    }
    /*
      The wood went into the building, so its upkeep is the building's: a
      deed presented between the take and its save keeps the week it paid
      for, as a deed keeps the time (upkeep.until) in the next hands.
    */
    var c = Object.prototype.hasOwnProperty.call(claims, building) ? claims[building] : null;
    if (!c) {
      plog('upkeep wood for', nameOf(building), 'landed after its claim ended, so it keeps nothing up');
      return 'Nobody holds ' + nameOf(building) + ' now, so the Firewood kept nothing up.';
    }
    var until = upkeepMet(c);
    plog(c.name, 'kept up', nameOf(building), 'with', UPKEEP_WOOD_COUNT, 'Firewood, until', new Date(until).toISOString());
    var actor = onlineActorOf(c.by);
    if (actor) { redrawPanel(actor); }
    return 'The ' + UPKEEP_WOOD_COUNT + ' Firewood keep ' + nameOf(building) + ' up for the next ' +
           upkeepSpan(until - Date.now()) + '.';
  }

  /* Every mending under way: ended when the mender left, finished when the minute is up. */
  function upkeepTick() {
    var now = Date.now();
    for (var pid in upkeepState.mending) {
      if (!bedHas(upkeepState.mending, pid)) { continue; }
      var m = upkeepState.mending[pid];
      var actor = onlineActorOf(Number(pid));
      var cell = '';
      if (actor) { try { cell = String(mp.get(actor, 'worldOrCellDesc') || ''); } catch (e) { cell = ''; } }
      var c = holderOf(m.building);
      if (!actor || actor !== m.actor || cell !== m.building || !c || c.by !== Number(pid)) {
        delete upkeepState.mending[pid];
        plog('mending', nameOf(m.building), 'ended before the minute was up');
        if (actor) {
          tellBed(actor, !c || c.by !== Number(pid)
            ? nameOf(m.building) + ' is no longer yours, so the mending stops.'
            : 'You left ' + nameOf(m.building) + ' before the minute was up, so the mending did not count. Mend again to start it over.');
          redrawPanel(actor);
        }
        continue;
      }
      if (now - m.at < UPKEEP_MEND_MS) { continue; }
      delete upkeepState.mending[pid];
      // The wood met the week while the minute ran: the minute counts for nothing more.
      if (!upkeepAsks(c)) {
        tellBed(actor, upkeepLine(m.building, c));
        redrawPanel(actor);
        continue;
      }
      var was = c.upkeep;
      var until = upkeepMet(c);
      if (!save()) {
        if (was) { c.upkeep = was; } else { delete c.upkeep; }
        tellBed(actor, 'The register could not write the mending down, so it did not count. Ask staff to check it.');
        redrawPanel(actor);
        continue;
      }
      plog(c.name, 'kept up', nameOf(m.building), 'with a minute of mending, until', new Date(until).toISOString());
      tellBed(actor, 'You mended ' + nameOf(m.building) + '. It is kept up for the next ' +
                     upkeepSpan(until - now) + '.');
      redrawPanel(actor);
    }
  }

  if (g.__thornswoodUpkeepTimer) { try { clearInterval(g.__thornswoodUpkeepTimer); } catch (e) { plog('the old upkeep timer would not stop:', e); } }
  g.__thornswoodUpkeepTimer = setInterval(guard('upkeepTick', upkeepTick), UPKEEP_EVERY_MS);

  /*
    ------------------------------------------------------------------- beds

    WHOSE BED IT IS DECIDES THE REST, AND A BED IS ONE THE SERVER SAW
    (#1392, #1603).

    Patrick's answers on #1603, 4 Oct. The holder names who may sleep there,
    with buttons and not commands. A night is 8 hours. Nobody sells a night
    through the server: "they pay from a regular trade and then the owner can
    grant bed access". And the rest goes by common sense, up to your own bed:

      what you are resting on                            an hour   kind
      a seat                                               20      sit
      a bed or bedroll nobody can lend you                 25      rough
      a seat with a fire in reach                          35      campfire
      a bed or bedroll nobody can lend you, by a fire      45      camp
      an inn or temple bed nobody holds (#2246)            40      common
      the same, by a fire                                  45      commonfire
      a bed you are allowed in: a guest, a key, a deed     50      inn
      your own bed                                         80      bed

    The numbers live in NEEDS.recover in the needs block, and this hands it
    the kind. docs/systems/exhaustion.md has the same table.

    A BEDROLL RESTS LESS THAN A BED (#8129, Patrick, 6 Dec 2026: "bedrolls
    shouldnt rest as much as a normal bed though aswell"). Whose it is picks
    the row the same way, and a bedroll takes that row's bedroll twin
    (ROLL_KIND), each under its bed in NEEDS.recover: on the road 22, by a
    fire 38, in an inn or temple nobody holds 35 and 40 by a fire, one you
    are allowed 45, your own 70. Which it is, is the bed's own record
    (bedKind), never the client's word.

    WHO IS ALLOWED. The holder sleeps in their own bed. A guest is somebody
    the holder looked at inside the building and let sleep there with the
    look prompt's key (sleepHere, below), for one night. Anybody carrying the
    building's key or its deed is allowed too, the two things that already
    open its locked door (mayPass). A bed in a building somebody else holds,
    who has let you do none of those, is refused. A bed in a building nobody
    holds, or out of doors, is nobody's to lend, and that is the 25, or the
    45 by a fire. A bedroll laid on the road (the furniture block, #8129) is
    its owner's to pick up and nobody's to lend, the same as any other
    bedroll out of doors.

    A GUEST IS ONE NIGHT, NIGHT_MS from when the holder pressed the key, in
    every bed of that building. One night rather than until taken back,
    because a night is what was paid for in the trade, and the holder does
    not have to remember to end it. Somebody who lives there carries a key.
    The holder can end a night sooner, from the look prompt or from the
    property page in the K panel. A guest names the holder who let them in,
    so a building that changes hands does not keep the last holder's guests.

    HOW THE SERVER KNOWS A BED OR A SEAT. mp.onActivate is handed the
    furniture when somebody presses it, the same way it is handed a door, and
    the base's own record says what it is: a FURN whose editor id names a
    bed, a bedroll, or a chair, bench, stool or throne, read once per base
    through mp.lookupEspmRecordById and remembered. Any other FURN is
    furniture and nothing more: a forge, a chopping block, a lean. /rest then
    asks what this person last pressed and whether they are still within
    BED_REACH of it in the same cell. The word after /rest is not asked, and
    neither is the client's own guess at furniture: the plugin says /rest bed
    when somebody lies down and /rest sit when they sit, and the server
    answers by what was pressed. The building is the bed's own cell, the same
    way the take limit finds whose a chest is, because a building here is its
    interior cell.

    A FIRE IN REACH is the distance the client already reports for warmth,
    the needs block's own n.fire (docs/systems/temperature.md): a fire close
    enough to warm you is close enough to rest by.

    SIT ON THE EMOTE WHEEL IS A SEAT ON THE GROUND (#1631). Nothing is
    pressed and no line is sent for it, so the server reads what it can see:
    the engine's lastAnimEvent, the last animation the client sent for its
    own character, which the engine clears the moment they move. While that
    is the wheel's Sit, they are sitting, at the seat's 20, or the campfire's
    35 with a fire in reach, the same as a chair. Standing up, walking off or
    playing another emote ends it on the next measure, without a word, the
    way getting off a chair says nothing.

    WHILE THE PLACE IS TRUE. Every BED_EVERY_MS the places people are resting
    in are measured again: walk away, lose the key, let the night run out,
    move off from the fire, and the rest stops or changes rate. Somebody who
    comes into the world already resting in a place the server did not see
    them take stops too, and sits or lies down again.

    THE PLACE ENDS WITH THE SESSION (#1734). Nobody comes back into the world
    sitting or lying down, so the beds let go of where somebody sat or lay on
    the first tick that finds them gone, with who was seen and what they
    pressed. Coming back is then the same first sight as after a restart: up,
    once the needs block has counted a night in a bed (#1606, settle's
    arrival). Measured in the fork (engine/skymp at a247ef2): the
    only thing that puts a client's own character into furniture is the
    server's answer to a press (MpObjectReference::ProcessActivateNormal,
    FURN, SendOpenContainer, and the client's onOpenContainerMessage
    activating it). Who occupies a piece of furniture is held in memory and
    is not saved. PartOne::SetUserActor, which hands a reconnecting client its
    character, clears the last animation as well. On the client,
    thornswood-front.js's restSent starts false. Until #1734 the beds kept
    the record for 48 hours offline (LYING_FORGET_MS) and the first sight
    passed over anybody still in it. So somebody who logged out on a seat
    and came back without a restart was counted resting at the seat's rate
    while standing beside it, and was told they had left it when they walked
    off.

    NO GOLD MOVES FOR A NIGHT. It is paid in a trade between two people, and
    the server keeps no price. The book is beds.json beside the register
    rather than a field on a claim, so the register's own reader and writer
    are untouched. The book is guests and nothing else: the prices, paid
    nights and kept takings #1392's book held are not read (#3265, #4258).
    The takings were gold handed to a holder from a second file with nothing
    tying it to the pack, and nothing had added to them since #3265; the
    alpha carries no data over, so they went rather than move.
  */
  // INVENTED: far enough to stand beside a double bed and press it, near
  // enough that the next room's bed is not this one.
  var BED_REACH = 200;
  // Patrick, #1603: a night is 8 hours, the time the Rest clock takes to empty.
  var NIGHT_MS = 8 * 3600000;
  var BED_EVERY_MS = 5000;
  var GUEST_NAME_MAX = 64;
  /* A bed by its editor id. Bedrolls first, since they say bed too. The
     others are words that hold the letters and are not beds. */
  var BEDROLL_EDID = /bedroll/i;
  var BED_EDID = /bed/i;
  var NOT_BED_EDID = /bedside|embed|riverbed|flowerbed/i;
  /* A seat by its editor id, the same way. A workbench is a bench to the
     letters and a crafting station to everybody else. */
  var SEAT_EDID = /chair|bench|stool|throne/i;
  var NOT_SEAT_EDID = /workbench|crafting/i;
  /* The emote wheel's Sit, by its event (thornswood-emotes.js), lowercased
     the way the engine's is compared. See the block. */
  var GROUND_SIT = 'idlesitcrossleggedenter';
  /* Every kind of rest this hands the needs block. */
  var REST_KINDS = { sit: true, rough: true, campfire: true, camp: true, inn: true, bed: true,
                     common: true, commonfire: true,
                     rollrough: true, rollcamp: true, rollcommon: true, rollcommonfire: true,
                     rollinn: true, rollbed: true };
  /* A bed's kind of rest to the same place's bedroll (#8129). See the block. */
  var ROLL_KIND = { rough: 'rollrough', camp: 'rollcamp', common: 'rollcommon', commonfire: 'rollcommonfire',
                    inn: 'rollinn', bed: 'rollbed' };

  /*
    AN INN OR A TEMPLE NOBODY HOLDS (#2246).

    Djinn, #dev-test-results, 26 Sep: survival starts too harsh, and where
    somebody rests or logs out should decide how much comes back: an inn or a
    temple the most, out in the wild the least. Until this, a bed in an inn
    nobody holds was "a bed nobody can lend you", the same 25 an hour as a
    bedroll on the road, and no logout fill. Every new character used to
    arrive in one of nine inns (CHARGEN), and arrives a short walk from one
    since #2622; none of those is held unless a person claimed it, so it is
    most new characters' first night.

    So the beds now know an inn or a temple when they see one, and hand the
    needs block two kinds of their own: common, a bed there, and commonfire,
    the same bed with a fire in reach. What each is worth, awake and at a
    logout, is NEEDS.recover and NEEDS.away in the needs block, the one table
    of the balance. Patrick's numbers, 12 Oct 2026 on #2246: 40 an hour
    awake, 45 by a fire, nothing drains while logged out there, and a night
    away gives full rest and 15 on hunger and thirst.

    WHAT AN INN OR A TEMPLE IS, read off the game's own records the way a
    bed is (bedKind): the room's CELL names its location (XLCN), and the
    location carries LocTypeInn or LocTypeTemple. Asked once per room through
    mp.lookupEspmRecordById and kept. Measured against the load order on
    11 Oct (Build-WakeTable.js's reader over every plugin switched on): 33
    rooms are inns and 17 are temples, every one of the nine arrival inns
    among them. A house the game sells as a home is not an inn, whatever
    else it carries: Riften's Honeyside has LocTypeInn as well as
    LocTypePlayerHouse. A held building is never this: its holder decides
    who sleeps there, as before.
  */
  var REST_PLACE_KEYWORDS = { LocTypeInn: 'inn', LocTypeTemple: 'temple' };
  var NOT_REST_PLACE_KEYWORDS = { LocTypePlayerHouse: true };
  var restPlaces = {};

  function u32At(b, at) {
    if (!b || b.length < at + 4) { return 0; }
    return ((b[at] | (b[at + 1] << 8) | (b[at + 2] << 16)) + b[at + 3] * 0x1000000) || 0;
  }

  function recordField(rec, type) {
    var fields = (rec && rec.fields) || [];
    for (var i = 0; i < fields.length; i++) {
      if (fields[i] && String(fields[i].type) === type) { return fields[i].data || null; }
    }
    return null;
  }

  function editorIdOf(rec) {
    var edid = rec ? textOf(rec.editorId) : '';
    return (edid || textOf(recordField(rec, 'EDID'))).replace(/\0+$/, '');
  }

  function globalFrom(res, local) {
    if (!local) { return 0; }
    if (!res || typeof res.toGlobalRecordId !== 'function') { return 0; }
    try { return Number(res.toGlobalRecordId(local)) || 0; } catch (e) { return 0; }
  }

  /* 'inn', 'temple', or '' for any other room or a worldspace, by the room's
     own records. An answer the engine could not give is '', the road. */
  function restPlaceOf(cellDesc) {
    cellDesc = String(cellDesc || '');
    if (!cellDesc) { return ''; }
    if (bedHas(restPlaces, cellDesc)) { return restPlaces[cellDesc]; }
    var place = '';
    try {
      var cres = mp.lookupEspmRecordById(idOf(cellDesc));
      var cell = cres && cres.record;
      if (cell && String(cell.type) === 'CELL') {
        var loc = globalFrom(cres, u32At(recordField(cell, 'XLCN'), 0));
        var lres = loc ? mp.lookupEspmRecordById(loc) : null;
        var kw = (lres && lres.record) ? recordField(lres.record, 'KWDA') : null;
        var found = '';
        for (var k = 0; kw && k + 4 <= kw.length; k += 4) {
          var kres = mp.lookupEspmRecordById(globalFrom(lres, u32At(kw, k)));
          var word = editorIdOf(kres && kres.record);
          if (bedHas(NOT_REST_PLACE_KEYWORDS, word)) { found = ''; break; }
          if (!found && bedHas(REST_PLACE_KEYWORDS, word)) { found = REST_PLACE_KEYWORDS[word]; }
        }
        place = found;
      }
    } catch (e) { place = ''; }
    restPlaces[cellDesc] = place;
    if (place) { plog('rest place:', cellDesc, 'is', place === 'inn' ? 'an inn' : 'a temple'); }
    return place;
  }

  function bedHas(o, k) { return !!o && Object.prototype.hasOwnProperty.call(o, k); }

  /* Who pressed which furniture, who is resting on what, and who has been
     seen since coming in. On globalThis, so a hot reload keeps them. */
  if (!g.__thornswoodBedState) {
    g.__thornswoodBedState = { pressed: {}, lying: {}, seen: {} };
  }
  var bedState = g.__thornswoodBedState;

  // ------------------------------------------------------------ the book --

  function bedBookPath() {
    var path = require('path');
    return path.join(path.dirname(registerPath()), 'beds.json');
  }

  /* Rebuilt field by field, the same discipline as the register: a guest is
     a holder, a time and a name. */
  function loadBedBook() {
    var out = { guests: {} };
    var raw = bedRead.doc;
    if (!raw || typeof raw !== 'object') { return out; }
    var now = Date.now();
    function add(b, who, by, at, name) {
      if (!b || b === '__proto__' || who === '__proto__') { return false; }
      if (!((Number(who) || 0) > 0) || !(by > 0) || !(at > 0) || (now - at) >= NIGHT_MS) { return false; }
      if (!bedHas(out.guests, b)) { out.guests[b] = {}; }
      if (bedHas(out.guests[b], who)) { return false; }
      out.guests[b][who] = { by: by, at: at, name: String(name || '').slice(0, GUEST_NAME_MAX) };
      return true;
    }
    var guests = (raw.guests && typeof raw.guests === 'object') ? raw.guests : {};
    for (var b in guests) {
      if (!bedHas(guests, b) || !guests[b] || typeof guests[b] !== 'object') { continue; }
      for (var who in guests[b]) {
        var gst = bedHas(guests[b], who) ? guests[b][who] : null;
        if (!gst || typeof gst !== 'object') { continue; }
        add(b, who, Number(gst.by) || 0, Number(gst.at) || 0, gst.name);
      }
    }
    return out;
  }

  /* Nights that have run out leave the book. Answers the holders whose
     guests changed, so their property page can be drawn again. */
  function pruneGuests() {
    var now = Date.now();
    var gone = {};
    for (var b in bedBook.guests) {
      if (!bedHas(bedBook.guests, b)) { continue; }
      var row = bedBook.guests[b];
      for (var who in row) {
        if (bedHas(row, who) && (now - row[who].at) >= NIGHT_MS) {
          gone[row[who].by] = true;
          delete row[who];
        }
      }
      if (!Object.keys(row).length) { delete bedBook.guests[b]; }
    }
    return gone;
  }

  function saveBedBook() {
    try {
      storeWrite(bedBookPath(), JSON.stringify({ guests: bedBook.guests }, null, 1), bedRead);
      return true;
    } catch (e) {
      plog('could not write the bed book:', e);
      return false;
    }
  }

  var bedRead = storeRead(bedBookPath(), 'inn guest');
  var bedBook = loadBedBook();

  // ------------------------------------------------------------ the beds --

  function textOf(v) {
    if (typeof v === 'string') { return v; }
    var out = '';
    if (v && typeof v.length === 'number') {
      for (var i = 0; i < v.length && v[i]; i++) { out += String.fromCharCode(v[i]); }
    }
    return out;
  }

  /* 'bed', 'roll', 'seat', 'furn' for any other furniture, or '' for
     anything that is not furniture, asked of the engine once per base and
     kept. An answer the engine could not give is '', not a bed. */
  var bedKinds = {};
  function bedKind(baseDesc) {
    baseDesc = String(baseDesc || '');
    if (!baseDesc) { return ''; }
    if (bedHas(bedKinds, baseDesc)) { return bedKinds[baseDesc]; }
    var kind = '';
    try {
      var res = mp.lookupEspmRecordById(idOf(baseDesc));
      var rec = res && res.record;
      if (rec && String(rec.type) === 'FURN') {
        var edid = textOf(rec.editorId);
        var fields = rec.fields || [];
        for (var i = 0; !edid && i < fields.length; i++) {
          if (fields[i] && String(fields[i].type) === 'EDID') { edid = textOf(fields[i].data); }
        }
        kind = 'furn';
        if (BEDROLL_EDID.test(edid)) { kind = 'roll'; }
        else if (BED_EDID.test(edid) && !NOT_BED_EDID.test(edid)) { kind = 'bed'; }
        else if (SEAT_EDID.test(edid) && !NOT_SEAT_EDID.test(edid)) { kind = 'seat'; }
      }
    } catch (e) { kind = ''; }
    bedKinds[baseDesc] = kind;
    return kind;
  }

  /* Called from onActivate for every press. Writes only for furniture. */
  function bedTouched(actorId, refrId, baseDesc) {
    var kind = bedKind(baseDesc);
    if (!kind || !actorId || !refrId) { return; }
    bedState.pressed[actorId] = { ref: refrId, roll: kind === 'roll', what: kind, at: Date.now() };
  }

  function stillAt(actorId, refrId) {
    var d = distanceTo(actorId, refrId);
    return d >= 0 && d <= BED_REACH;
  }

  function isBuilding(cell) {
    return !!cell && (bedHas(BUILDING_NAME, cell) || bedHas(claims, cell));
  }

  /* The room or worldspace a bed stands in. */
  function bedCell(refrId) {
    try { return String(mp.get(refrId, 'worldOrCellDesc') || ''); } catch (e) { return ''; }
  }

  /* The building a bed stands in, which is its cell when that is one. */
  function bedBuilding(refrId) {
    if (roomFixture('roomBed', refrId)) { return ROOM_HOUSE; }
    var cell = bedCell(refrId);
    return isBuilding(cell) ? cell : '';
  }

  /* This person's night at this building, or null. See the block. */
  function guestOf(building, held, profileId) {
    if (!held || !profileId || !bedHas(bedBook.guests, building)) { return null; }
    var row = bedBook.guests[building];
    var gst = bedHas(row, profileId) ? row[profileId] : null;
    if (!gst || gst.by !== held.by || (Date.now() - gst.at) >= NIGHT_MS) { return null; }
    return gst;
  }

  /* The holder, a guest tonight, or somebody carrying its key or its deed. */
  function allowedIn(actorId, profileId, building, held) {
    if (!held) { return false; }
    if (profileId && held.by === profileId) { return true; }
    if (guestOf(building, held, profileId)) { return true; }
    if (holdsKey(actorId, building)) { return true; }
    if (holdsDeed(actorId, building)) { return true; }
    // Its master key counts as a key for the beds (#2254).
    if (holdsMasterKey(actorId, building)) { return true; }
    return false;
  }

  /* A fire close enough to warm this person, by the distance their client
     reports for warmth. See the block. */
  function fireNear(actorId) {
    var needs = g.__thornswoodNeeds;
    if (!needs || !needs.settle) { return false; }
    var n = null;
    try { n = needs.settle(actorId); } catch (e) { return false; }
    return !!n && typeof n.fire === 'number' && n.fire >= 0;
  }

  /* Sitting on the ground with the wheel's Sit, by the engine's last
     animation for them. See the block. */
  function sitsOnGround(actorId) {
    var ev = '';
    try { ev = String(mp.get(actorId, 'lastAnimEvent') || '').toLowerCase(); } catch (e) { return false; }
    return ev === GROUND_SIT;
  }

  /*
    What this bed is to this person: a kind of rest, or a refusal. Asked
    when they lie down and again on every tick. See the table in the block.
    roll is whether it is a bedroll, by its base's record (bedKind).
  */
  function bedVerdict(actorId, profileId, ref, roll) {
    var out = bedVerdictOfBed(actorId, profileId, ref);
    if (roll && out.kind) { out.kind = ROLL_KIND[out.kind] || out.kind; }
    return out;
  }

  function bedVerdictOfBed(actorId, profileId, ref) {
    var building = bedBuilding(ref);
    var held = building ? holderOf(building) : null;
    var out = { building: building, held: held, kind: '', line: '', guest: null, place: '' };
    if (!held) {
      // An inn or a temple nobody holds is its own kind (#2246); see
      // restPlaceOf. Anywhere else nobody holds is the road.
      out.place = restPlaceOf(bedCell(ref));
      var fire = fireNear(actorId);
      out.kind = out.place ? (fire ? 'commonfire' : 'common') : (fire ? 'camp' : 'rough');
      return out;
    }
    if (profileId && held.by === profileId) {
      // A place in disrepair rests its holder as it rests a guest, at 50 (#4564). See upkeep.
      out.disrepair = upkeepMissed(held);
      out.kind = out.disrepair ? 'inn' : 'bed';
      return out;
    }
    if (upkeepMissed(held)) { out.disrepair = true; }
    if (allowedIn(actorId, profileId, building, held)) {
      out.kind = 'inn';
      out.guest = guestOf(building, held, profileId);
      return out;
    }
    out.line = nameOf(building) + ' is ' + held.name + '\'s, and they have not let you ' +
               'sleep there. A night there is theirs to give.';
    return out;
  }

  function personName(actorId) {
    try {
      var a = mp.get(actorId, 'appearance');
      if (a && a.name) { return String(a.name); }
    } catch (e) { }
    return 'somebody';
  }

  function profileOf(actorId) {
    try { return Number(mp.get(actorId, 'profileId')) || 0; } catch (e) { return 0; }
  }

  function onlineActorOf(profileId) {
    var online = [];
    try { online = mp.get(0, 'onlinePlayers') || []; } catch (e) { return 0; }
    for (var i = 0; i < online.length; i++) {
      if (profileOf(online[i]) === profileId) { return online[i]; }
    }
    return 0;
  }

  function tellBed(actorId, line) {
    try { notify(actorId, line); } catch (e) { }
    try { say(actorId, line); } catch (e) { }
  }

  /*
    /rest, whatever word follows it. Answers the line to say, or '' for
    nothing. The plugin says /rest bed when somebody lies down and /rest sit
    when they sit on any other furniture, and this answers by what they
    pressed: a bed or a bedroll is the bed's verdict, a seat is a seat, and
    other furniture (a forge, a chopping block) is not a rest and is answered
    with nothing, because the plugin says sit at every piece of furniture that
    is not a bed and the server is what tells them apart.
  */
  function bedRest(actorId, profileId) {
    var needs = g.__thornswoodNeeds;
    if (!needs || !needs.resting) { return 'That is not running on this server.'; }
    if (!actorId || !profileId) {
      return 'The server cannot find your character right now. Give it a moment and try again.';
    }
    var p = bedHas(bedState.pressed, actorId) ? bedState.pressed[actorId] : null;
    if (!p || !stillAt(actorId, p.ref)) {
      return 'There is nothing here to rest on. Sit down or lie down and it counts; saying the word does not.';
    }
    if (p.what === 'furn') { return ''; }
    var e = { ref: p.ref, roll: !!p.roll, seat: p.what === 'seat', kind: '', guestAt: 0,
              at: Date.now() };
    var v = null;
    if (e.seat) {
      e.kind = fireNear(actorId) ? 'campfire' : 'sit';
    } else {
      v = bedVerdict(actorId, profileId, p.ref, !!p.roll);
      if (v.line) { return v.line; }
      e.kind = v.kind;
      e.guestAt = v.guest ? v.guest.at : 0;
    }
    var previous = bedHas(bedState.lying, actorId) ? bedState.lying[actorId] : null;
    bedState.lying[actorId] = e;
    var line = needs.resting(actorId, e.kind);
    if (!e.seat && (!previous || previous.ref !== e.ref)) {
      var college = g.__thornswoodCollege;
      if (college && college.bedRested) { college.bedRested(actorId); }
    }
    // Sitting down says nothing: people sit at every table in every inn, and
    // the Rest bar is what shows it counting.
    if (e.seat) { return ''; }
    // Your own bed in a place in disrepair rests you as a guest's would (#4564).
    if (v && v.disrepair && v.held && v.held.by === profileId) {
      return (line ? line + ' ' : '') + nameOf(v.building) + ' has fallen into disrepair, so its beds rest you as a guest\'s would ' +
             'until its upkeep is met.';
    }
    return line || 'You are resting.';
  }

  /* They got up, or rest somewhere else now. Answers 'seat' when it was a
     seat they got off, so getting up from one is not said either. */
  function bedOff(actorId) {
    var e = bedHas(bedState.lying, actorId) ? bedState.lying[actorId] : null;
    delete bedState.lying[actorId];
    return (e && e.seat) ? 'seat' : '';
  }

  /* Off a place the server no longer counts, without touching any other
     kind of rest they may have started since. */
  function getUp(actorId, needs) {
    delete bedState.lying[actorId];
    if (!needs || !needs.settle || !needs.resting) { return false; }
    var n = null;
    try { n = needs.settle(actorId); } catch (e) { return false; }
    if (!n || !REST_KINDS[n.resting]) { return false; }
    try { needs.resting(actorId, ''); } catch (e) { return false; }
    return true;
  }

  /* '' while the place still counts, at whatever rate it counts now,
     otherwise the line to say. */
  function stillLying(actorId, e, needs) {
    if (!e.ground && !stillAt(actorId, e.ref)) {
      return e.seat ? 'You have left the seat, so you are not resting on it now.'
                    : 'You have left the bed, so you are not resting in it now.';
    }
    var v = null;
    var kind = '';
    if (e.seat) {
      kind = fireNear(actorId) ? 'campfire' : 'sit';
    } else {
      v = bedVerdict(actorId, profileOf(actorId), e.ref, !!e.roll);
      kind = v.kind;
    }
    if (kind) {
      if (v) { e.guestAt = v.guest ? v.guest.at : 0; }
      if (kind === e.kind) { return ''; }
      // Still a place they may rest, at another rate: a key handed over in the
      // night, a key lost with the night still given, a fire reached or left.
      // The beds' book takes the new rate only once the needs record has it
      // (#5999): a refused write leaves both on the old one, and has said
      // itself in the needs block's write().
      try { needs.resting(actorId, kind); e.kind = kind; }
      catch (err) { if (!(err && err.notSaved)) { plog('the rest rate for', personName(actorId), 'failed:', err); } }
      return '';
    }
    if (e.guestAt && v.building && v.held) {
      return (Date.now() - e.guestAt) >= NIGHT_MS
        ? ('Your night at ' + nameOf(v.building) + ' is over.')
        : (v.held.name + ' has stopped letting you sleep at ' + nameOf(v.building) + '.');
    }
    return v.line || 'That bed does not count for you now.';
  }

  /* The holder's K panel again, so its property page shows tonight's guests. */
  function redrawPanel(actorId) {
    var c = g.__thornswoodCharacter;
    if (!actorId || !c || !c.stateOf || !c.writeState) { return; }
    var s = c.stateOf(actorId);
    if (s) { c.writeState(actorId, s); }
  }

  function bedTick() {
    var needs = g.__thornswoodNeeds;
    var online = [];
    try { online = mp.get(0, 'onlinePlayers') || []; } catch (e) { return; }
    var on = {};
    for (var i = 0; i < online.length; i++) { on[online[i]] = true; }
    // Gone from the world, and off whatever they pressed or rested on with
    // it (#1734): THE PLACE ENDS WITH THE SESSION, in the block.
    for (var s in bedState.seen) {
      if (bedHas(bedState.seen, s) && !on[s]) { delete bedState.seen[s]; }
    }
    for (var p in bedState.pressed) {
      if (bedHas(bedState.pressed, p) && !on[p]) { delete bedState.pressed[p]; }
    }
    for (var l in bedState.lying) {
      if (bedHas(bedState.lying, l) && !on[l]) { delete bedState.lying[l]; }
    }
    // Come into the world resting in a place nobody saw them take: after a
    // restart, or back from a logout. A place they took this session, before
    // this first sight of them, stays.
    for (var j = 0; j < online.length; j++) {
      var id = online[j];
      if (bedState.seen[id]) { continue; }
      bedState.seen[id] = true;
      if (bedHas(bedState.lying, id)) { continue; }
      if (getUp(id, needs)) {
        plog(personName(id), 'came in resting in a place the server did not see, so they are up');
      }
    }
    var now = Date.now();
    // Sitting down on the ground with the wheel's Sit (#1631). See the block.
    for (var gi = 0; gi < online.length; gi++) {
      var sat = online[gi];
      if (bedHas(bedState.lying, sat) || !needs || !needs.resting || !sitsOnGround(sat)) { continue; }
      var gk = fireNear(sat) ? 'campfire' : 'sit';
      bedState.lying[sat] = { ref: 0, roll: false, seat: true, ground: true, kind: gk, guestAt: 0, at: now };
      needs.resting(sat, gk);
    }
    for (var k in bedState.lying) {
      if (!bedHas(bedState.lying, k)) { continue; }
      var e = bedState.lying[k];
      var who = Number(k);
      // Up off the ground, which is no news, the way getting off a chair is not.
      if (e.ground && !sitsOnGround(who)) { getUp(who, needs); continue; }
      var why = stillLying(who, e, needs);
      if (why) {
        getUp(who, needs);
        tellBed(who, why);
      }
    }
    // A night that ran out leaves the book and the holder's property page.
    var ended = pruneGuests();
    var changed = false;
    for (var h in ended) {
      if (bedHas(ended, h)) { changed = true; redrawPanel(onlineActorOf(Number(h))); }
    }
    if (changed) { saveBedBook(); }
  }

  // ---------------------------------------------------------- the guests --

  /*
    A guest's name as the holder knows them (#10904): the name a friend
    knows, and "a stranger" for somebody the holder has not met, as the look
    prompt showed them when "Let sleep here" was pressed (#7476). The night
    book and the property log keep the real name, for staff.
  */
  function guestSeen(viewerActor, pid, name, first) {
    var soc = g.__thornswoodSocial;
    if (soc && soc.knowsProfile && !soc.knowsProfile(viewerActor, pid)) { return first ? 'A stranger' : 'a stranger'; }
    return name;
  }

  /* The guests of a building tonight, by name as the viewer knows them, for the property page. */
  function guestsOf(building, viewerActor) {
    var held = holderOf(building);
    var out = [];
    if (!held || !bedHas(bedBook.guests, building)) { return out; }
    var row = bedBook.guests[building];
    for (var who in row) {
      if (!bedHas(row, who) || !guestOf(building, held, Number(who))) { continue; }
      out.push({ pid: Number(who),
                 name: guestSeen(viewerActor, Number(who), row[who].name || 'somebody who paid for the night', true) });
    }
    out.sort(function (a, b) { return a.name < b.name ? -1 : (a.name > b.name ? 1 : 0); });
    return out;
  }

  /*
    For the look prompt, asked by the social block's near list for each two
    people in the same cell: 0 when the first cannot let the second sleep
    there, 1 when they can, 2 when they already have.
  */
  function sleepMark(holderPid, guestPid, cell) {
    if (!holderPid || !guestPid || holderPid === guestPid || !bedHas(claims, cell)) { return 0; }
    var held = holderOf(cell);
    if (!held || held.by !== holderPid) { return 0; }
    return guestOf(cell, held, guestPid) ? 2 : 1;
  }

  /* The night ends now. The guest is told, and got up if they are lying in
     one of its beds and nothing else lets them stay. */
  function endGuest(building, pid, line) {
    if (bedHas(bedBook.guests, building)) { delete bedBook.guests[building][pid]; }
    saveBedBook();
    var guest = onlineActorOf(pid);
    if (!guest) { return; }
    var needs = g.__thornswoodNeeds;
    var e = bedHas(bedState.lying, guest) ? bedState.lying[guest] : null;
    var why = (e && !e.seat && bedBuilding(e.ref) === building) ? stillLying(guest, e, needs) : '';
    if (why) { getUp(guest, needs); }
    tellBed(guest, why || line);
  }

  /*
    THE HOLDER LETS SOMEBODY SLEEP THERE, OR STOPS (#1603).

    Patrick: the holder names who may sleep there, "with buttons and GUI, not
    commands". The look prompt draws "Let sleep here" while a holder looks at
    somebody inside a building they hold, and its key sends /sleephere with
    that person's form id, the way the trade key sends /trade. Pressed on a
    guest, it ends their night. The property page in the K panel sends
    /sleephere stop <profile> <building> beside each guest's name. Nobody
    types either, and help never names them.

    Everything is measured here: the building is the cell the holder stands
    in, the holder is the register's, and the guest is in that same cell.
  */
  function sleepHere(parts, actorId, profileId, toProfile) {
    var raw = String((parts && parts[1]) || '');
    if (raw === 'stop') { return stopGuest(parts, actorId, profileId, toProfile); }
    var them = /^[0-9a-f]{1,8}$/i.test(raw) ? parseInt(raw, 16) : 0;
    var cell = '';
    try { cell = String(mp.get(actorId, 'worldOrCellDesc') || ''); } catch (e) { cell = ''; }
    var building = isBuilding(cell) ? cell : '';
    var held = building ? holderOf(building) : null;
    if (!held || !profileId || held.by !== profileId) {
      toProfile(profileId, building
        ? ('Only whoever holds ' + nameOf(building) + ' lets people sleep there.')
        : 'Stand inside a building you hold to let somebody sleep there.');
      return true;
    }
    var online = [];
    try { online = mp.get(0, 'onlinePlayers') || []; } catch (e) { online = []; }
    var theirs = '';
    if (them && them !== actorId && online.indexOf(them) !== -1) {
      try { theirs = String(mp.get(them, 'worldOrCellDesc') || ''); } catch (e) { theirs = ''; }
    }
    var pid = (theirs === cell) ? profileOf(them) : 0;
    var name = nameOf(building);
    if (!pid || pid === profileId) {
      toProfile(profileId, 'Look at somebody inside ' + name + ' with you, then press the key.');
      return true;
    }
    var who = personName(them);
    var seen = guestSeen(actorId, pid, who, true);
    if (guestOf(building, held, pid)) {
      endGuest(building, pid, held.name + ' has stopped letting you sleep at ' + name + '.');
      plog(held.name, 'stopped letting', who, 'sleep at', name);
      toProfile(profileId, seen + ' may no longer sleep at ' + name + '.');
      redrawPanel(actorId);
      return true;
    }
    if (!bedHas(bedBook.guests, building)) { bedBook.guests[building] = {}; }
    bedBook.guests[building][pid] = { by: held.by, at: Date.now(), name: who.slice(0, GUEST_NAME_MAX) };
    saveBedBook();
    plog(held.name, 'let', who, 'sleep at', name, 'for a night');
    toProfile(profileId, seen + ' may sleep at ' + name + ' for one night, 8 hours from now. ' +
                         'Look at them and press the same key to end it sooner.');
    tellBed(them, held.name + ' lets you sleep at ' + name + ' tonight. Lie down in any of its beds.');
    redrawPanel(actorId);
    return true;
  }

  /* /sleephere stop <profile> <building>, from the property page. */
  function stopGuest(parts, actorId, profileId, toProfile) {
    var pid = Number((parts && parts[2]) || 0) || 0;
    var building = (parts && parts.length > 3) ? parts.slice(3).join(' ') : '';
    var held = building ? holderOf(building) : null;
    if (!held || !profileId || held.by !== profileId) {
      toProfile(profileId, building && isBuilding(building)
        ? ('Only whoever holds ' + nameOf(building) + ' lets people sleep there.')
        : 'That is not a building you hold.');
      return true;
    }
    var name = nameOf(building);
    var gst = guestOf(building, held, pid);
    if (!gst) {
      toProfile(profileId, 'Nobody by that name is sleeping at ' + name + ' tonight.');
      redrawPanel(actorId);
      return true;
    }
    var who = gst.name || 'Your guest';
    endGuest(building, pid, held.name + ' has stopped letting you sleep at ' + name + '.');
    plog(held.name, 'stopped letting', who, 'sleep at', name);
    toProfile(profileId, guestSeen(actorId, pid, who, true) + ' may no longer sleep at ' + name + '.');
    redrawPanel(actorId);
    return true;
  }

  if (g.__thornswoodBedTimer) { try { clearInterval(g.__thornswoodBedTimer); } catch (e) { } }
  g.__thornswoodBedTimer = setInterval(
    guard('bedTick', bedTick), BED_EVERY_MS);

  g.__thornswoodBeds = {
    touched: bedTouched, rest: bedRest, off: bedOff, tick: bedTick,
    sleepHere: sleepHere, mark: sleepMark, guestsOf: guestsOf,
    kindOf: bedKind, verdict: bedVerdict, book: function () { return bedBook; },
    // An inn or a temple, by the room's records (#2246).
    placeOf: restPlaceOf,
    state: bedState, BED_REACH: BED_REACH, NIGHT_MS: NIGHT_MS, BED_EVERY_MS: BED_EVERY_MS
  };


  /*
    ------------------------------------------------------- where a board is

    Patrick asked for the physical boards with guessed coordinates, to be
    adjusted later. THESE COORDINATES ARE NOT GUESSED, and that is better than
    what was asked for: they are the nine arrival points out of the chargen
    table, one inn per hold, which are real positions that people are already
    teleported to and stood up at every time a character is made. A number I
    invented for the ground outside a keep would be a number nobody had ever
    stood on, and the first thing anybody would find is that the board is
    inside a rock.

    So the board in each hold starts at that hold's inn, which is where a
    notice board belongs anyway, and a steward moves it with /board here the
    moment somebody decides it should be by the keep instead. That is the
    adjustment Patrick asked for, done by walking to the spot rather than by
    editing a file and shipping a release.

    NO NEW RECORD AND NO PLACED REFERENCE. A board is a PLACE: a cell and a
    point in it. Adding an activator to Thornswood-Content.esp and placing nine
    references would need the plugin rebuilt, sent to the server and packed to
    every client, and a corrupt plugin takes the whole server down for
    everybody. A place needs none of that and reads the same from the chair:
    stand by the board, say /notice, and it goes up.
  */
  var BOARD_REACH = 400;

  /*
    ============================ THE NINE SITES, AND WHERE THEY CAME FROM =====

    Djinn, 22 September, in "Borad location coords", nine towns with a facing
    each, and his own next step written under them: "Suggest allocation then
    verification and orientation". This is the allocation. The verification is
    somebody standing on each one, and it is not done.

    THEY ARE OUTSIDE NOW, WHICH IS THE POINT OF THEM. The boards were seeded
    at each hold's INN, out of the chargen arrival table, because those were
    the only positions this server had ever stood anybody on and a number
    invented for the ground outside a keep would have put a board inside a
    rock. That reasoning was right and it is what these replace: a coordinate
    somebody walked to and read off beats one nobody has ever stood on, and
    beats an inn, because a notice board belongs in the open where people pass
    it.

    WHAT WAS CHECKED HERE, because none of it was taken on trust. DATA.capitals
    is this file's own table of the nine towns, and every one of Djinn's falls
    a short walk from its capital: Winterhold 478 units, Dawnstar 760, Morthal
    1031, Falkreath 1057, Windhelm 2898, Riften 3242, Markarth 3366, Whiterun
    4526. That is the spread you get between a map marker and a spot by a gate,
    and it puts all eight in the same worldspace the capitals are in, which is
    Tamriel.

    SOLITUDE IS 51,950 UNITS FROM ITS CAPITAL and is the one that does not fit.
    The capitals table has Solitude at -58079.7, 110488.4; this coordinate is
    at -6486.7, 104407.2, which is most of a hold away. So it is either a
    different worldspace or a slip, and it is left in with the others
    DELIBERATELY RATHER THAN DROPPED OR CORRECTED: correcting it would be me
    inventing a number, which is the thing the inn seeding existed to avoid,
    and dropping it would leave Solitude on its inn with nothing saying why.
    It is on the To Do List to walk to. If it is wrong, /board move solitude
    fixes it from the chair in one line.

    THE Z AND THE FACING ARE THE SAME KIND OF UNVERIFIED. BOARD_REACH is 400,
    so a height that is out by more than that leaves a board nobody can reach
    while standing under it, and that is the first thing verification should
    check. The facing turns the board object, which the server stands at
    every board and turns to this facing (standBoard, #2516).
  */
  /*
    EVERY SPOT CARRIES ITS OWN CELL OR WORLDSPACE (#2516). Until 15 Oct all
    nine were sent as Tamriel, 3c:Skyrim.esm. Patrick on dev, 12 Oct, saw no
    board inside Whiterun, and Whiterun's appeared only once he walked out of
    the gate: Solitude, Whiterun, Windhelm, Riften and Markarth are walled
    cities, each its own worldspace inside the walls, and their numbers were
    read inside them. Measured 15 Oct:
      - the game's own NPCs placed near each point (game/data/NPC-SPAWNS.csv)
        stand in WhiterunWorld 1a26f, RiftenWorld 16bb4, WindhelmWorld 1691d
        and MarkarthWorld 16d71;
      - Solitude has no NPC within 3,000, so the cell its point falls in was
        read out of Skyrim.esm: cell -16, 25 holds 252 references in
        SolitudeWorld 37edf and 20 in Tamriel, the same shape as Whiterun's
        (243 in WhiterunWorld, 14 in Tamriel), so the city is SolitudeWorld;
      - Falkreath, Morthal and Winterhold have NPCs in Tamriel, and Dawnstar
        is an open town, so those four stay Tamriel.
    A steward standing where a board should be and pressing Move it here on
    the Office tab still moves it anywhere in one press: moveBoard records
    the cell or worldspace, the point and the facing where they stand.

    EACH SPOT OUTSIDE TAMRIEL CARRIES AN ANCHOR (#2516, 15 Oct). The server
    stands a board with the fork's ObjectReference.MoveTo, which can only take
    a reference into another worldspace or cell next to a reference that is
    already there. Until now that was a person who happened to be in the city,
    so a city board appeared only once somebody walked in. The anchor is a
    vanilla reference near the spot that never moves, so every board stands at
    server start. It has to be a kind of reference the server loads at all:
    the fork's WorldState::AttachEspmRecord loads only NPCs, furniture,
    activators, doors, containers, items and harvestables, and skips every
    STAT, so an XMarker cannot be one. Each anchor below is a persistent,
    enabled door, container or furniture reference, read out of the plugins
    on One and checked against every plugin in game/data/last-plugin.json's
    load order (only JKs Skyrim.esp touches one, moving Windhelm's wood pile
    25 units). standBoard reads where the server has the anchor and moves the
    board by the difference, so a mod moving an anchor moves no board.
    FACING IS THE WAY A READER LOOKS. Djinn's nine numbers are the direction
    somebody reading the board faces, so the board itself is turned the other
    way, facing + 180 (boardAngle; Patrick, 15 Oct, A on #2516). Raven Rock's
    inn has no number, so 0, and its board faces south.
  */
  var BOARD_SITES = {
    /*
      SOLITUDE'S X WAS MISSING A DIGIT, corrected 23 September, and it is a
      correction rather than a number somebody made up.

      Djinn walked to all nine and wrote them down. Eight fall between 478 and
      4,526 units of their own capital in DATA.capitals. Solitude was 51,950
      away, which is most of a hold, and this entry has said since then that
      correcting it would be inventing a number.

      IT IS NOT AN INVENTION, because the same person wrote down a second
      Solitude coordinate on a different day for a different reason. His
      Solitude CHOPPING BLOCK, in entry 17, is -64263, 106003.5, -8377.8. Set
      that beside what was here:

        board          -6486.7   104407.2   -8405.9
        chopping block -64263.0  106003.5   -8377.8

      The Z agrees to 28 units and the Y to 1,596. Only the X disagrees, by
      57,776. That is not two different places, it is one place with a decimal
      point in the wrong column: -6486.7 is the digits 64867 read as a number a
      tenth the size. Put the point where the other two axes say it belongs and
      the board is 1,707 units from his own chopping block in the same city,
      which is the same short walk the other eight are from their capitals.

      Still worth standing at: -64867 is where those digits point, and only
      somebody in the world can say whether it is a wall. /board move solitude
      settles it for good and a deploy will never touch it again.
    */
    solitude:   { cell: '37edf:Skyrim.esm', pos: [-64867, 104407.2, -8405.9], facing: 9.9, where: 'Solitude',
                  anchor: '101d9d:Skyrim.esm' },   // SDoorFrontGate, the enabled city gate, 639 away
    whiterun:   { cell: '1a26f:Skyrim.esm', pos: [23139.4, -7891.7, -3494.4], facing: 188.4, where: 'Whiterun',
                  anchor: 'cdd7a:Skyrim.esm' },    // WoodChoppingBlock, 550 away
    // Riften's stood across the walkway (#6623): Djinn's spot, 174559.5,
    // -94337, 11130.2, had the board's front over the street. Moved 72 units
    // onto the verge beside it, facing the way Djinn set it, where the station
    // measurement's board rule (Build-StationSites.py, board_check) finds it
    // clear and its readers stand at the street's edge.
    riften:     { cell: '16bb4:Skyrim.esm', pos: [174623.5, -94305, 11133.8], facing: 38, where: 'Riften',
                  anchor: '4227f:Skyrim.esm' },    // RiftenDoorLoad01, 560 away
    windhelm:   { cell: '1691d:Skyrim.esm', pos: [134265.1, 35842.3, -12397.5], facing: 85.8, where: 'Windhelm',
                  anchor: '23592:Skyrim.esm' },    // WoodPile, 876 away (JKs Skyrim.esp moves it 25)
    markarth:   { cell: '16d71:Skyrim.esm', pos: [-173494.7, 5049.1, -3447.6], facing: 72, where: 'Markarth',
                  anchor: '1c38b:Skyrim.esm' },    // DweDoorLarge01Load, 472 away
    falkreath:  { cell: '3c:Skyrim.esm', pos: [-30342.2, -87022.7, -3119.1], facing: 56.6, where: 'Falkreath' },
    morthal:    { cell: '3c:Skyrim.esm', pos: [-38766.1, 64411.9, -13920.9], facing: 251.2, where: 'Morthal' },
    dawnstar:   { cell: '3c:Skyrim.esm', pos: [32216.4, 102314, -13263], facing: 110, where: 'Dawnstar' },
    winterhold: { cell: '3c:Skyrim.esm', pos: [109969.6, 100594.4, -9033], facing: 241.4, where: 'Winterhold' }
  };

  /*
    RAVEN ROCK, THE TENTH BOARD, #1374. The page: "Raven Rock's board starts
    at that town's inn until a steward walks it somewhere better."

    Vanilla Skyrim has one inn in Raven Rock, The Retching Netch, in
    Dragonborn.esm. Its interior cell is 17ec0:Dragonborn.esm
    (DLC2RRTheRetchingNetch in game/data/doors.json). The point is where its
    innkeeper, Geldis Sadri, is placed (ref 18291:Dragonborn.esm in
    game/data/merchant-traders.json), which is the spot
    game/data/guild-sites.json already gives Raven Rock's guild site and
    docs/systems/merchants-guild.md calls where that town's board starts.

    Raven Rock is not in the chargen table, so the inn fallback in
    seededBoards never found it and only nine boards were ever seeded. A town
    in here is seeded only when that table did not already give it a board.
    A steward's /board move takes it over for good, the same as any other
    board, because seedBoards keeps a placed board whatever the seeding says.
  */
  var BOARD_INNS = {
    ravenrock: { cell: '17ec0:Dragonborn.esm', pos: [-39, -178.2, 0], where: 'Raven Rock',
                 anchor: '25029:Dragonborn.esm' }   // DLC2RRGeldisVendorChest, 226 away
  };

  /*
    WHICH SEEDING A BOARD IS STANDING ON, AND WHY A NUMBER RATHER THAN A FLAG.

    boards is SAVED, in the register beside the claims and the notices, and it
    is written every time anything in that register is. So on any server that
    has been played on, loadPart('boards') answers and seededBoards() is never
    reached again: changing the table above would move the boards on a fresh
    server and on no other, which is the failure where the fix reads perfectly
    and nothing in the world changes.

    So a seeded board carries the seed it came from and is replaced when that
    number moves. 1 is the inn seeding and is what every board written before
    today has, by not carrying the field at all. A board a STEWARD placed with
    /board move carries no seed and is never touched again, because that is
    somebody's decision about their own hold and a deploy must not walk over
    it. The next time these coordinates change, this number goes up and the
    boards follow, except the ones people have moved on purpose.
  */
  // 6: Riften's off the walkway, 23 December (#6623).
  // 5: each board turned to face its readers, facing + 180, 15 October (#2516).
  // 4: the five walled cities in their own worldspaces, 15 October (#2516).
  var BOARD_SEED = 6;   // 3: Solitude's X, 23 September. See BOARD_SITES above.

  var boards = seedBoards(loadPart('boards', null));

  /*
    The saved boards, brought up to the current seeding. A null saved copy is a
    server that has never written its register, which takes the whole table.
  */
  function seedBoards(saved) {
    var out = {};
    var hold;
    if (saved && typeof saved === 'object') {
      for (hold in saved) {
        // The room's fixtures come from Dev's station book, never town data.
        if (hold === 'testroom' || !Object.prototype.hasOwnProperty.call(saved, hold)) { continue; }
        var b = saved[hold];
        if (!b || typeof b !== 'object') { continue; }
        // No seed field at all is a board a steward placed, OR one written by
        // the inn seeding before this field existed. Those two are told apart
        // by `placed`, which moveBoard writes and nothing else ever did.
        if (b.placed) { out[hold] = b; continue; }
        if (b.seed === BOARD_SEED) { out[hold] = b; continue; }
        // Anything else is an older seeding and is replaced below.
      }
    }
    var fresh = seededBoards();
    var moved = 0;
    for (hold in fresh) {
      if (!Object.prototype.hasOwnProperty.call(fresh, hold)) { continue; }
      if (out[hold]) { continue; }
      out[hold] = fresh[hold];
      // The board and box the server already stood for it (#2516) are moved
      // to the new spot by standBoard, not left behind beside a new pair.
      var had = saved && typeof saved === 'object' ? saved[hold] : null;
      if (had && had.ref) { out[hold].ref = had.ref; }
      if (had && had.boxRef) { out[hold].boxRef = had.boxRef; }
      moved++;
    }
    if (moved) {
      plog('boards: seeding', moved, 'of', Object.keys(fresh).length,
           'to sites ' + BOARD_SEED + '; the rest were placed by a steward');
    }
    return out;
  }

  function seededBoards() {
    var out = {};
    /*
      Djinn's nine first, which are outdoor sites in Tamriel. Any town the
      table above does not name falls back to that hold's INN, out of PASSAGES,
      which is the chargen table and is top level in this file: each town's
      arrival carries the interior cell descriptor and the exact point somebody
      is stood up at when they pick that home. Those are positions the server
      has already put people on, over and over, so a town with no site is on a
      real spot rather than on nothing.
    */
    try {
      for (var desc in PASSAGES) {
        if (!Object.prototype.hasOwnProperty.call(PASSAGES, desc)) { continue; }
        var t = PASSAGES[desc];
        if (!t || !t.key) { continue; }
        var site = Object.prototype.hasOwnProperty.call(BOARD_SITES, t.key)
          ? BOARD_SITES[t.key] : null;
        if (site) {
          out[t.key] = { cell: site.cell,
                         pos: [site.pos[0], site.pos[1], site.pos[2]],
                         facing: site.facing,
                         where: site.where || t.town || t.key,
                         seed: BOARD_SEED };
          continue;
        }
        if (t.arrival && t.arrival.desc && t.arrival.pos) {
          out[t.key] = { cell: t.arrival.desc,
                         pos: [t.arrival.pos[0], t.arrival.pos[1], t.arrival.pos[2]],
                         where: t.town || t.key,
                         seed: BOARD_SEED };
        }
      }
    } catch (e) {
      plog('could not seed the boards from the town table:', e);
    }
    for (var inn in BOARD_INNS) {
      if (!Object.prototype.hasOwnProperty.call(BOARD_INNS, inn) || out[inn]) { continue; }
      var at = BOARD_INNS[inn];
      out[inn] = { cell: at.cell, pos: [at.pos[0], at.pos[1], at.pos[2]],
                   where: at.where || inn, seed: BOARD_SEED };
    }
    return out;
  }

  /** The hold whose board somebody is standing at, or null. */
  function boardHere(actorId) {
    var cell = null, pos = null;
    try { cell = mp.get(actorId, 'worldOrCellDesc'); } catch (e) { return null; }
    try { pos = mp.get(actorId, 'pos'); } catch (e) { return null; }
    if (!cell || !pos) { return null; }
    for (var hold in boards) {
      if (!Object.prototype.hasOwnProperty.call(boards, hold)) { continue; }
      var b = boards[hold];
      if (!b || b.cell !== cell || !b.pos) { continue; }
      var dx = pos[0] - b.pos[0], dy = pos[1] - b.pos[1], dz = pos[2] - b.pos[2];
      if (Math.sqrt(dx * dx + dy * dy + dz * dz) <= BOARD_REACH) { return hold; }
    }
    return null;
  }

  /** The nearest board within reach of a click, or null. */
  // at is where the caller already has them ({ cell, pos }), so the P panel's
  // pass does not read it from the engine a second time (#5283).
  function nearestBoard(actorId, within, at) {
    var cell = null, pos = null;
    if (at) { cell = at.cell; pos = at.pos; }
    else {
      try { cell = mp.get(actorId, 'worldOrCellDesc'); } catch (e) { return null; }
      try { pos = mp.get(actorId, 'pos'); } catch (e) { return null; }
    }
    if (!cell || !pos) { return null; }
    var best = null;
    var bestD = within;
    for (var hold in boards) {
      if (!Object.prototype.hasOwnProperty.call(boards, hold)) { continue; }
      var b = boards[hold];
      if (!b || b.cell !== cell || !b.pos) { continue; }
      var dx = pos[0] - b.pos[0], dy = pos[1] - b.pos[1], dz = pos[2] - b.pos[2];
      var d = Math.sqrt(dx * dx + dy * dy + dz * dz);
      if (d <= bestD) { bestD = d; best = { hold: hold, board: b, dist: d }; }
    }
    return best;
  }

  function refreshPanel(actorId) {
    try {
      var soc = g.__thornswoodSocial;
      if (soc && soc.push) { soc.push(actorId, true); }
    } catch (e) { }
  }

  /*
    THE NEWEST FORTY, NUMBERED BY WHERE THEY REALLY ARE. What a board shows on
    its own panel, to somebody standing at it.

    The typed reader this replaced had two faults in one loop. It showed the
    OLDEST ten, so the eleventh paid posting in a hold was invisible for ever
    and the fee was taken first. And it numbered the lines 1..10 by their
    position in the listing while take indexes the real array, so the moment
    anything was hidden the numbers a person could read stopped being the
    numbers they could take.

    A notice somebody took down stays in the list marked down, so it is
    skipped here and leaves a gap in the numbers rather than moving every
    newer one. See unpin below. `older` counts what is still up and not among
    the forty. A proclamation is always among them: the court chose how long it
    stays, and forty newer notes must not push it off.
  */
  function boardPlace(hold) { return (boards[hold] && boards[hold].where) || hold; }

  /*
    BOARD TAKINGS, a Steward's own: this week's papers by kind, the fees paid
    for them and the court's share of it, off the papers themselves, taken
    down ones included. The rest of a fee leaves the world (settledBoardCost).
  */
  function boardTakings(hold) {
    var since = Date.now() - 7 * 86400000, by = {};
    (notices[hold] || []).forEach(function (n) {
      if (!n || !(Number(n.at) >= since) || !Number.isSafeInteger(n.fee)) { return; }
      var kind = n.haul ? 'haul' : n.parcel ? 'parcel' : n.letter ? 'letter' : n.wanted ? 'wanted' : n.job ? 'job' : 'notice';
      var row = by[kind] || (by[kind] = { kind: kind, count: 0, fees: 0, court: 0 });
      row.count++; row.fees += n.fee; row.court += Number(n.court) || 0;
    });
    return ['notice', 'job', 'wanted', 'letter', 'parcel', 'haul'].filter(function (k) { return by[k]; }).map(function (k) { return by[k]; });
  }

  /* What somebody has up for somebody else to do, on one board: My jobs, Posted. */
  function postedOf(hold, profileId) {
    var seesWho = isGuard(profileId, hold) || isStewardOf(profileId, hold) || isStaffHere(profileId);
    return (notices[hold] || []).map(function (n, i) {
      if (!n || n.down || !n.job || n.wanted || Number(n.by) !== Number(profileId)) { return null; }
      return { n: i + 1, title: n.letter ? (n.parcel ? 'Parcel for ' : 'Letter for ') + (n.to || 'somebody') : n.haul ? 'Haul to ' + boardPlace(n.dest) + ': ' + (n.text || '') : String(n.title || ''),
               reward: Math.floor(Number(n.pay)) || 0, taken: n.taken ? (seesWho ? (n.takenName || 'somebody') : 'Taken') : '', haul: !!n.haul, letter: !!n.letter };
    }).filter(Boolean).reverse();
  }

  /* Every haul somebody of the company is carrying, for the company: On the road. */
  function haulsOnRoad() {
    var out = [];
    LEDGER_HOLDS.forEach(function (from) {
      (notices[from] || []).forEach(function (n, i) {
        if (!n || !n.haul || n.down || !n.taken) { return; }
        out.push({ from: from, n: i + 1, goods: String(n.text || ''), where: boardPlace(from), dest: boardPlace(n.dest), driver: n.takenName || 'somebody', at: Number(n.takenAt) || 0 });
      });
    });
    return out.sort(function (a, b) { return b.at - a.at; });
  }
  function wallOf(hold, profileId) {
    var list = notices[hold] || [];
    var rows = [];
    var up = 0;
    var seesWho = isGuard(profileId, hold) || isStewardOf(profileId, hold) || isStaffHere(profileId);
    for (var i = list.length - 1; i >= 0; i--) {
      var n = list[i];
      if (n.down || (n.office && Number(n.expiresAt) > 0 && Number(n.expiresAt) <= Date.now())) { continue; }
      up++;
      // The court's own papers stay in sight until they come down or run out.
      if (rows.length >= WALL_ROWS && !n.office) { continue; }
      /*
        A notice or a job (#2554) has a title, which is what the list shows,
        and its body in text, which the panel shows when it is opened. A
        job's reward is held on the ledger until its poster says it is done.
        A letter and a haul keep their one line.
      */
      var plain = !n.letter && !n.haul;
      rows.push({
        n: i + 1,
        job: !!n.job,
        letter: !!n.letter,
        name: n.name || 'somebody',
        title: plain ? String(n.title || '') : '',
        reward: (plain && n.job) ? (Math.floor(Number(n.wanted && n.bounty != null ? n.bounty : n.pay)) || 0) : 0,
        at: Number(n.at) || 0,
        text: n.letter ? sealed(n) : (n.haul ? haulText(n) : (n.text || '')),
        taken: n.taken ? (seesWho ? (n.takenName || 'somebody') : 'Taken') : '',
        office: !!n.office, expiresAt: Number(n.expiresAt) || 0,
        mine: Number(n.by) === Number(profileId),
        held: !!(n.job && Number(n.taken) === Number(profileId)),
        haul: !!n.haul,
        // A haul's own parts, which its paper shows apart.
        goods: n.haul ? String(n.text || '') : '',
        dest: n.haul ? boardPlace(n.dest) : '',
        pay: n.haul ? Math.floor(Number(n.pay)) || 0 : 0,
        alive: !!(n.wanted && n.alive),
        parcel: !!n.parcel,
        // A wanted poster (#4565): a job whose reward a guard of the hold pays out.
        wanted: !!(n.wanted && n.job && plain),
        writtenBounty: n.wanted && n.bounty != null
      });
    }
    return { rows: rows, older: up - rows.length };
  }

  // Private posting evidence, never the public wall or letter body. Each of
  // the ten ledgers contributes at most its last 32 slots, including down
  // posts. Missing older evidence is uncertainty, not a failed posting.
  // profileId is the one the social tick read for this actor in this pass;
  // reading it again here, before and after the scan, doubled the tick's
  // profile reads (#6879). The character is still checked on both sides of
  // the scan by its desc and runtime identity.
  function boardSubmissions(actorId, profileId) {
    try {
      var desc = mp.getDescFromId(actorId);
      var runtime = mp.getActorRuntimeIdentity(actorId);
      if (!Number.isSafeInteger(profileId) || profileId < 1 ||
          typeof desc !== 'string' || !desc || typeof runtime !== 'string' || !/^[1-9][0-9]{0,19}$/.test(runtime)) return null;
      var found = [];
      for (var h = 0; h < LEDGER_HOLDS.length; h++) {
        var hold = LEDGER_HOLDS[h], list = notices[hold];
        if (!Array.isArray(list)) continue;
        for (var i = list.length - 1, first = Math.max(0, list.length - 32); i >= first; i--) {
          var n = list[i], meta = n && n.boardSubmission;
          var kind = n && n.haul && !n.letter ? 'haul' : n && n.letter && !n.haul ? (n.parcel ? 'parcel' : 'letter') : '';
          if (!meta || meta.version !== 1 || typeof meta.id !== 'string' || !/^[0-9a-f]{32}$/.test(meta.id) ||
              meta.kind !== kind || !kind ||
              meta.actorDesc !== desc || n.by !== profileId || typeof n.at !== 'number' || !Number.isFinite(n.at)) continue;
          found.push({ id: meta.id, kind: kind, hold: hold, status: 'posted', at: n.at, index: i });
        }
      }
      found.sort(function (a, b) { return b.at - a.at || b.index - a.index || a.hold.localeCompare(b.hold); });
      var counts = { letter: 0, haul: 0, parcel: 0 };
      var results = found.filter(function (r) { return counts[r.kind]++ < 16; }).map(function (r) {
        return { id: r.id, kind: r.kind, hold: r.hold, status: r.status };
      });
      if (mp.getDescFromId(actorId) !== desc || mp.getActorRuntimeIdentity(actorId) !== runtime) return null;
      return { owner: { profileId: profileId, actorDesc: desc, runtime: runtime }, results: results };
    } catch (e) {
      plog('could not read private board posting evidence:', e);
      return null;
    }
  }

  /** What the board panel draws. Null until they are near one. */
  function boardPanel(actorId, profileId, at) {
    var near = nearestBoard(actorId, 1500, at);
    if (!near) { return null; }
    var hold = near.hold;
    var b = near.board;
    var here = near.dist <= BOARD_REACH;
    var town = here && !b.testRoom;
    var wall = [];
    var older = 0;
    var mine = [];
    if (here) {
      var seen = wallOf(hold, profileId);
      wall = seen.rows;
      older = seen.older;
      mine = jobsOf(profileId);
    }
    /*
      THE HAUL'S TWO BUTTONS (#1393). Ask for a haul needs the towns it can go
      to, every board but this one. Confirm needs the hauls that came here:
      taken, not down, and for the person who posted it or a steward, the
      two confirmHaul lets through. A steward also takes a haul down from
      the wall, which unpin lets them do.
    */
    // A steward of this board's hold (#2551): Steward of it, or its Jarl.
    var steward = town && isStewardOf(profileId, hold);
    // A guard of this board's hold takes down any post on it (#502), and so
    // does its Jarl (#2551, Patrick, 15 Oct: that hold's Guard or Jarl).
    var guard = town && (isGuard(profileId, hold) || isJarlOf(profileId, hold));
    // A guard of this board's hold, and only a guard, confirms a wanted
    // poster's bounty was earned (#4565, decided 22 Oct).
    var bountyGuard = town && isGuard(profileId, hold);
    var dests = [];
    var arrivals = [];
    if (town) {
      for (var d = 0; d < LEDGER_HOLDS.length; d++) {
        var to = LEDGER_HOLDS[d];
        if (to === hold || !Object.prototype.hasOwnProperty.call(boards, to)) { continue; }
        dests.push({ hold: to, where: (boards[to] && boards[to].where) || to });
      }
      for (var f = 0; f < LEDGER_HOLDS.length; f++) {
        var from = LEDGER_HOLDS[f];
        var sent = notices[from] || [];
        for (var a = 0; a < sent.length; a++) {
          var hl = sent[a];
          if (!hl || !hl.haul || hl.down || hl.dest !== hold || !hl.taken) { continue; }
          if (Number(hl.by) !== Number(profileId) && !steward) { continue; }
          if (Number(hl.taken) === Number(profileId)) { continue; }
          var hp = Math.floor(Number(hl.pay)) || 0;
          arrivals.push({ from: from, at: Number(hl.takenAt) || 0, dest: boardPlace(hold), where: (boards[from] && boards[from].where) || from,
                          n: a + 1, name: hl.name || 'somebody', text: hl.text || '',
                          hauler: hl.takenName || 'somebody', pay: hp, kept: haulTenth(hp, hl) || 0 });
        }
      }
    }
    var submit = [];
    var pack = [];
    var company = town && typeof g.__thornswoodIsCompany === 'function' && !!g.__thornswoodIsCompany(profileId);
    if (town) {
      // What Send a parcel offers (#4560): the pack's stacks, not gold and not
      // worn, the way the drop box's Leave it offers them. postParcel checks
      // the stack is still there when the parcel arrives.
      var inv = null;
      try { inv = mp.get(actorId, 'inventory'); }
      catch (e3) { plog('could not read the pack for the board panel of', Number(actorId).toString(16) + ':', e3); }
      var entries = (inv && inv.entries) || [];
      for (var p = 0; p < entries.length; p++) {
        var e = entries[p];
        if (!e || Number(e.baseId) === GOLD_ID || e.worn || e.wornLeft) { continue; }
        pack.push({ mark: stackMark(e), what: itemName(e), count: Number(e.count) || 0 });
      }
      if (g.__thornswoodBooks) { submit = g.__thornswoodBooks.priceLists(profileId); }
    }
    return {
      hold: hold,
      where: b.where || hold,
      testRoom: b.testRoom,
      x: b.pos[0], y: b.pos[1], z: b.pos[2],
      here: here,
      paid: Number(funds[hold]) || 0,
      fees: { notice: boardFee(hold, 'notice', NOTICE_FEE), job: boardFee(hold, 'job', JOB_FEE),
        letter:boardFee(hold,'letter',LETTER_FEE),parcel:boardFee(hold,'parcel',LETTER_FEE),
        haul:boardFee(hold,'haul',g.__thornswoodCompany&&g.__thornswoodCompany.haulFee?g.__thornswoodCompany.haulFee():JOB_FEE) },
      wall: wall,
      older: older,
      jobs: mine,
      submit: submit,
      pricePapers: here && g.__thornswoodBooks && g.__thornswoodBooks.ledgers ? Object.values((g.__thornswoodBooks.ledgers() || {})[hold] || {}).map(function (list) { return { name: list.name, at: list.at, prices: list.prices || [] }; }) : [],
      // The hold's active dungeons (dungeon-rumours.ts, trouble).
      trouble: here && g.__thornswoodDungeonRumours ? g.__thornswoodDungeonRumours.trouble(hold) : [],
      steward: steward,
      guard: guard,
      staff: town && isStaffHere(profileId),
      company: company,
      road: company ? haulsOnRoad() : [],
      posted: here ? postedOf(hold, profileId) : [],
      takings: steward ? boardTakings(hold) : null,
      // The company's share of a hundred gold of pay, by its terms now.
      haulCut: haulTenth(100) || 0,
      court: town && (isCourtOf(profileId, hold) || isJarlOf(profileId, hold)),
      bountyGuard: bountyGuard,
      dests: dests,
      arrivals: arrivals,
      pack: pack,
      // Who a letter or a parcel may be for (#4834): the profile id the pick sends, and the name it shows.
      letterTo: town ? letterAddressees(actorId) : [],
      parcelPayMin: PARCEL_PAY_MIN
    };
  }

  /*
    THE LETTERS SOMEBODY WAS HANDED, to read again (U25, Patrick, 16 Dec: a
    letter you are handed "also lands in the inbox to read again", and 21 Dec:
    it stays until they delete it). Nothing is copied. A letter that has come
    off a board keeps its words in the register with who it went to, so those
    are the letters, however they came: from a courier, with a parcel, or out
    of the drop box. Deleting one takes its words out of the register.

    The social view carries letters: { list, open }. list is every one, newest
    first: { id, from, by, at, parcel }, by being the courier's name, "a
    stranger" while the reader does not know it (#7476), or '' for one
    collected at a drop box, and parcel what came with it, or ''. open
    is the one being read, { id, text }, so no words are sent until they are
    asked for. /board letter <id> opens one, with no id it closes, and
    /board forget <id> deletes one. Nobody types either.

    keptLetters is every character's, in one pass over the boards, thrown away
    by every save and read again when it is next wanted.
  */
  var keptLetters = null;
  var letterReads = {};
  function lettersOf(profileId) {
    if (!keptLetters) {
      keptLetters = {};
      Object.keys(notices).forEach(function (hold) {
        (notices[hold] || []).forEach(function (n, i) {
          if (!n || !n.letter || !n.delivered || !n.deliveredTo || !n.text) { return; }
          // A deleted courier leaves "somebody". A letter collected in person has no courier (#11027).
          var carried = n.taken || n.takenName === 'somebody';
          (keptLetters[n.deliveredTo] || (keptLetters[n.deliveredTo] = [])).push({
            id: hold + ':' + (i + 1) + ':' + n.at, from: n.name || 'somebody', by: carried ? n.takenName || 'somebody' : '',
            byPid: Number(n.taken) || 0, at: n.delivered,
            parcel: n.parcel ? (Number(n.parcel.count) > 1 ? n.parcel.count + ' ' : '') + (n.parcel.what || 'a parcel') : '' });
        });
      });
      Object.keys(keptLetters).forEach(function (pid) { keptLetters[pid].sort(function (a, b) { return b.at - a.at; }); });
    }
    return keptLetters[profileId] || [];
  }
  /* The paper a letter's id names, only while it is still that character's. */
  function letterKept(profileId, id) {
    if (!lettersOf(profileId).some(function (l) { return l.id === id; })) { return null; }
    var at = String(id).split(':');
    return notices[at[0]][Number(at[1]) - 1];
  }
  function lettersView(profileId, actorId) {
    var id = letterReads[profileId], n = id ? letterKept(profileId, id) : null;
    var soc = g.__thornswoodSocial;
    var list = lettersOf(profileId).map(function (l) {
      return { id: l.id, from: l.from, at: l.at, parcel: l.parcel,
               by: l.byPid && !(soc && soc.knowsProfile && soc.knowsProfile(actorId, l.byPid)) ? 'a stranger' : l.by };
    });
    return { list: list, open: n ? { id: id, text: n.text } : null };
  }
  function letterCmd(verb, id, actorId, profileId, toProfile) {
    var n = id ? letterKept(profileId, id) : null;
    if (id && !n) { toProfile(profileId, 'You do not have that letter.'); }
    delete letterReads[profileId];
    if (n && verb === 'letter') { letterReads[profileId] = id; }
    if (n && verb === 'forget') {
      var text = n.text;
      delete n.text;
      if (!save(true)) { n.text = text; keptLetters = null; toProfile(profileId, 'Could not save that. The letter is still there.'); }
    }
    refreshPanel(actorId);
    return true;
  }

  /*
    A steward moves a hold's board to where they stand. Move it here, beside
    each board on the Office tab of the Esc menu, sends /board move <hold>
    (#1638); nobody types it. Only that hold's board (#2551): a steward is the
    Steward of one hold, so they move its board and no other, and its Jarl
    keeps the hold too.
  */
  function moveBoard(hold, actorId, profileId, toProfile, rotation, reason, cmd) {
    if (boards[hold] && boards[hold].testRoom) {
      toProfile(profileId, 'The test board stays in the test room.');
      return true;
    }
    var staff = isStaffHere(profileId);
    if (!isSteward(profileId) && !staff) {
      toProfile(profileId, 'Only a steward moves a board.');
      return true;
    }
    /*
      ONLY A BOARD THAT IS THERE, #1374. One board a town, ten towns. This
      took any word, so '/board move whiterum' saved an eleventh board that no
      hold's ledger knows about.
    */
    if (!Object.prototype.hasOwnProperty.call(boards, hold)) {
      toProfile(profileId, 'No board in ' + hold + '. The boards are ' +
                Object.keys(boards).join(', ') + '.');
      return true;
    }
    if (!isStewardOf(profileId, hold) && !staff) {
      toProfile(profileId, 'That is ' + ((boards[hold] && boards[hold].where) || hold) +
                '\'s board. Its Steward or its ' + seatTitle(hold) + ' moves it.');
      return true;
    }
    if(staff){
      var authority=g.__thornswoodStaff;
      var denied=!authority||typeof authority.unproven!=='function'?'Staff proof is unavailable.':authority.unproven(cmd,profileId);
      if(denied){toProfile(profileId,denied);return true;}
    }
    if (staff && !String(reason || '').trim()) { toProfile(profileId, 'Staff must give a reason to move a board.'); return true; }
    var cell = null, pos = null;
    try { cell = mp.get(actorId, 'worldOrCellDesc'); } catch (e) { cell = null; }
    try { pos = mp.get(actorId, 'pos'); } catch (e) { pos = null; }
    if (!cell || !pos) {
      toProfile(profileId, 'The server cannot tell where you are standing.');
      return true;
    }
    if (boards.testroom && cell === boards.testroom.cell) {
      toProfile(profileId, 'A town board cannot be moved into the test room.');
      return true;
    }
    /*
      `placed` is what stops a later deploy moving this back. seedBoards reads
      it: a board somebody walked to and put down is theirs, and a new seeding
      replaces only boards that are still sitting where this file put them.
      Keep the name the board already had rather than the hold key, so a board
      moved twice does not lose 'Whiterun' and become 'whiterun'.
    */
    if (staff) {
      try { g.__thornswoodStaff.record('boardmove', profileId, personName(actorId), 0, hold, String(reason).slice(0,200), 0, { hold:hold }); }
      catch (e) { toProfile(profileId, 'Could not record this staff move.'); return true; }
    }
    var was = boards[hold];
    // The facing too (#2516): the way the steward looks is the way a reader
    // looks, so the board is turned to face them (boardAngle, facing + 180).
    var face = null;
    try { var ang = mp.get(actorId, 'angle'); face = ang ? Number(ang[2]) : null; } catch (e) { face = null; }
    boards[hold] = { cell: cell, pos: [pos[0], pos[1], pos[2]],
                     where: (was && was.where) || hold, placed: Date.now(), placedBy: staff ? 'staff' : personName(actorId) };
    if (face !== null && isFinite(face)) { boards[hold].facing = (((face + (Number(rotation) || 0)) % 360) + 360) % 360; }
    if (was && was.ref) { boards[hold].ref = was.ref; }
    if (was && was.boxRef) { boards[hold].boxRef = was.boxRef; }
    if (!save(true)) { boards[hold] = was; toProfile(profileId, 'Could not save the board placement.'); return true; }
    plog(staff ? 'staff moved board: ' + String(reason).slice(0, 200) : 'a steward put', hold + '\'s board where they stood, at',
         cell, pos[0] + ',' + pos[1] + ',' + pos[2], 'facing', boards[hold].facing);
    standBoard(hold, actorId);
    return true;
  }

  /*
    ---------------------- THE BOARDS AND THEIR BOXES ARE THE SERVER'S (#2516)

    Each client used to put every board down itself: placeAtMe made the copy
    where the person stood, setPosition sent it to the town's spot, and the
    next check, two seconds later, looked for it with Game.getFormEx. A
    reference moved into a cell that is not loaded is unloaded, so the check
    missed it and put another down at the person, for every far town, every
    two seconds: Patrick on dev, 12 Oct, "it keeps adding the notice board on
    top of me as I walk", 1,073 such lines in his front log.

    So the server stands one board and one drop box per hold, as references of
    its own that every game is sent, and the client places nothing. mp.place
    makes the reference (at the middle of Tamriel), and the fork's own Papyrus
    ObjectReference.MoveTo, called through mp.callPapyrusFunction, puts it in
    its cell or worldspace at its point (PapyrusObjectReference::MoveTo: for
    an object it sets the cell, the angle and the point, and the point is
    saved). mp.set cannot: it refuses 'locationalData' for anything but an
    actor. MoveTo moves a reference next to another one, by an offset from
    where that other one is, and into its cell or worldspace. So each board
    moves next to an anchor that is already where it should go:
      - the steward who moved it, when one did;
      - else its spot's anchor (BOARD_SITES, BOARD_INNS), a vanilla door,
        container or bench that never moves, for the five walled cities and
        Raven Rock's inn;
      - else, in Tamriel or a board already in its own cell, the board itself.
    The offset is always the spot less where the server has the anchor NOW.
    It used to be the spot's own numbers for a board moved next to itself,
    which is right only for a reference still at Tamriel's 0, 0, 0, where
    mp.place makes it: a board already standing moved again went to twice
    its point. The box moves next to its board, at BOX_AT turned with the
    board (scripts/mods/Build-NoticeBoard.py prints it).

    THE ANGLE IS SET BEFORE THE MOVE. The fork's MpObjectReference::SetAngle
    only writes the change form and tells nobody: a client is sent an object's
    angle in the message that streams it to them, which a move into their
    area sends, and never again while it stays in their area. Turning after
    the move left everybody already near it seeing the reference at its old
    angle, 0 for a new one. That is what Patrick saw on dev on 15 Oct: the
    city boards, stood once he walked in, drawn at 0 instead of their facing,
    each wrong by a different amount, and the box, placed by the turned
    offset, off its shelf. MoveTo keeps the reference's own angle (no
    matchRotation), so turning first puts the right angle in that message.

    All of them stand when the server starts (standBoards). Nothing checks
    them again on a timer: a reference the server placed is kept with the
    world, and one that is not there at start is stood then.

    E on either is the server's to answer (boardActivated, from onActivate):
    the board opens only the board, the box only the box (Patrick, 12 Oct).
    The ids are kept on boards[hold] (ref, boxRef), saved with the register.
  */
  var BOARD_BASE_DESC = '593b:Thornswood-Content.esp';
  var BOX_BASE_DESC = '154d0:Thornswood-Content.esp';
  var BOX_AT = [-134.52, 4.0, 80.0];
  var TAMRIEL_DESC = '3c:Skyrim.esm';

  function refSelf(id) { return { type: 'form', desc: mp.getDescFromId(id) }; }
  function refCall(fn, id, args) {
    return mp.callPapyrusFunction('method', 'ObjectReference', fn, refSelf(id), args || []);
  }

  /* The reference is there and of this base, and in this cell when one is given. */
  function refStands(id, baseDesc, cell) {
    if (!id) { return false; }
    try {
      if (String(mp.get(id, 'baseDesc') || '').toLowerCase() !== baseDesc.toLowerCase()) { return false; }
      return !cell || String(mp.get(id, 'worldOrCellDesc') || '') === cell;
    } catch (e) { return false; }
  }

  /* The reference stands in this cell, within a unit of this point, turned to this angle, or tilted to these three. */
  function refAt(id, baseDesc, cell, pos, turn) {
    if (!refStands(id, baseDesc, cell)) { return false; }
    try {
      var p = mp.get(id, 'pos'), a = mp.get(id, 'angle');
      if (!p || !a) { return false; }
      var want = Array.isArray(turn) ? turn : [0, 0, turn];
      for (var i = 0; i < 3; i++) {
        if (Math.abs(p[i] - pos[i]) > 1) { return false; }
        if (!(Math.abs((((Number(a[i]) - want[i]) % 360) + 540) % 360 - 180) < 0.5)) { return false; }
      }
      return true;
    } catch (e) { return false; }
  }

  /* Which way a reader of this board looks: its own facing, else its town's, else 0. */
  function boardFacing(hold) {
    var b = boards[hold];
    var f = Number(b && b.facing);
    if (b && b.facing !== undefined && b.facing !== null && isFinite(f)) { return f; }
    var site = Object.prototype.hasOwnProperty.call(BOARD_SITES, hold) ? BOARD_SITES[hold] : null;
    f = site ? Number(site.facing) : 0;
    return isFinite(f) ? f : 0;
  }

  /* The board's own angle: it faces its reader, so the other way from where they look. */
  function boardAngle(hold) {
    return (((boardFacing(hold) + 180) % 360) + 360) % 360;
  }

  /* Where the box stands from its board's point: BOX_AT turned by the board's angle. */
  function boxOffset(face) {
    var h = face * Math.PI / 180;
    var c = Math.cos(h), s = Math.sin(h);
    return [BOX_AT[0] * c + BOX_AT[1] * s, -BOX_AT[0] * s + BOX_AT[1] * c, BOX_AT[2]];
  }

  /* The spot's anchor, when the board is still in that spot's cell or worldspace. 0 otherwise. */
  function siteAnchor(hold, cell) {
    var site = Object.prototype.hasOwnProperty.call(BOARD_SITES, hold) ? BOARD_SITES[hold]
      : (Object.prototype.hasOwnProperty.call(BOARD_INNS, hold) ? BOARD_INNS[hold] : null);
    if (!site || !site.anchor || site.cell !== cell) { return 0; }
    var id = 0;
    try { id = mp.getIdFromDesc(site.anchor) >>> 0; } catch (e) { id = 0; }
    if (!id) { return 0; }
    try { if (String(mp.get(id, 'worldOrCellDesc') || '') !== cell) { return 0; } } catch (e2) { return 0; }
    return id;
  }

  function placedBase(desc) {
    var id = 0;
    try { id = mp.getIdFromDesc(desc) >>> 0; } catch (e) { id = 0; }
    if (!id) { return 0; }
    // getIdFromDesc is arithmetic on the load order and answers for a record that is not there.
    try { if (!(mp.lookupEspmRecordById(id) || {}).record) { return 0; } } catch (e2) { return 0; }
    return id;
  }

  /* Move a reference next to anchor so that it lands on pos: the offset is from where the anchor is now. */
  function moveOnto(id, anchor, pos) {
    var at = mp.get(anchor, 'pos');
    refCall('MoveTo', id, [refSelf(anchor), pos[0] - at[0], pos[1] - at[1], pos[2] - at[2], false]);
  }

  /*
    Stand this hold's board and box where boards[hold] says, or move them
    there. anchor is the steward who just moved it, standing where it goes,
    when there is one. Answers whether the board stands.
  */
  function standBoard(hold, anchor) {
    var b = boards[hold];
    if (b && b.testRoom) { return false; }
    if (!b || typeof b.cell !== 'string' || !b.pos || b.pos.length !== 3) { return false; }
    var turn = boardAngle(hold);
    var changed = false;
    if (anchor || !refAt(b.ref, BOARD_BASE_DESC, b.cell, b.pos, turn)) {
      var id = refStands(b.ref, BOARD_BASE_DESC, '') ? b.ref : 0;
      // A new reference is made in Tamriel (mp.place), so in Tamriel it can
      // be its own anchor, the same as one already standing in its cell.
      var nextTo = anchor || siteAnchor(hold, b.cell) ||
        ((id ? refStands(id, BOARD_BASE_DESC, b.cell) : b.cell === TAMRIEL_DESC) ? -1 : 0);
      if (!nextTo) {
        // Only a board a steward put down in a cell with no anchor, whose
        // reference the server no longer has. Said, not guessed at.
        plog('boards: nothing to stand', hold + '\'s board next to in', b.cell + ';',
             'its reference', Number(b.ref || 0).toString(16), 'is not there');
        return false;
      }
      try {
        if (!id) {
          var base = placedBase(BOARD_BASE_DESC);
          if (!base) { plog('boards: the message board record is not in the load order'); return false; }
          id = mp.place(base);
        }
        if (nextTo === -1) { nextTo = id; }
        refCall('SetAngle', id, [0, 0, turn]);
        moveOnto(id, nextTo, b.pos);
      } catch (e) {
        plog('boards: could not stand', hold + '\'s board:', e);
        return false;
      }
      b.ref = id;
      changed = true;
      plog('boards: stood', hold + '\'s board', Number(id).toString(16), 'in', b.cell, 'at',
           b.pos.join(','), 'turned', turn, 'for a reader facing', boardFacing(hold));
    }
    var off = boxOffset(turn);
    var boxPos = [b.pos[0] + off[0], b.pos[1] + off[1], b.pos[2] + off[2]];
    if (changed || !refAt(b.boxRef, BOX_BASE_DESC, b.cell, boxPos, turn)) {
      var bid = refStands(b.boxRef, BOX_BASE_DESC, '') ? b.boxRef : 0;
      try {
        if (!bid) {
          var boxBase = placedBase(BOX_BASE_DESC);
          if (!boxBase) { plog('boards: the drop box record is not in the load order'); }
          else { bid = mp.place(boxBase); }
        }
        if (bid) {
          refCall('SetAngle', bid, [0, 0, turn]);
          moveOnto(bid, b.ref, boxPos);
          b.boxRef = bid;
          changed = true;
        }
      } catch (e3) {
        plog('boards: could not stand', hold + '\'s drop box:', e3);
      }
    }
    if (changed) { save(); }
    return true;
  }

  /*
    THE BOARD IN A GROUP'S HALL (office.ts), the same board with no box. It
    stands where this person stands, facing them. ref is the one it has, moved
    when it still stands. Answers the reference, or 0.
  */
  function hangBoard(ref, actorId) {
    try {
      var id = refStands(ref, BOARD_BASE_DESC, '') ? ref : 0, base = id ? 0 : placedBase(BOARD_BASE_DESC);
      if (!id && !base) { plog('boards: the message board record is not in the load order'); return 0; }
      var pos = mp.get(actorId, 'pos'), look = Number((mp.get(actorId, 'angle') || [])[2]) || 0;
      if (!id) { id = mp.place(base) >>> 0; }
      refCall('SetAngle', id, [0, 0, (((look + 180) % 360) + 360) % 360]);
      moveOnto(id, actorId, pos);
      return id;
    } catch (e) { plog('boards: could not stand a hall\'s board:', e); return 0; }
  }
  function boardUp(ref, cell) { return refStands(ref, BOARD_BASE_DESC, cell); }
  function dropBoard(ref) {
    if (!refStands(ref, BOARD_BASE_DESC, '')) { return; }
    try { refCall('Delete', ref, []); } catch (e) { plog('boards: could not take down a hall\'s board', Number(ref).toString(16) + ':', e); }
  }

  /* Every board and box stood where it should be, once, when the server starts. */
  function standBoards() {
    for (var hold in boards) {
      if (!Object.prototype.hasOwnProperty.call(boards, hold)) { continue; }
      standBoard(hold, 0);
    }
  }

  /*
    ------------------------------------------------- the woodworking benches

    #516. Bows, arrows, bolts, our three fishing poles and the fish trap are
    made at Thornswood-Content.esp's woodworking bench since #2529, not at
    the forge. No plugin places that bench anywhere, so the server stands
    one beside the public forge of each town in WOODWORKING_BENCHES, the way
    the notice boards stand (#2516): once, at start, with no timer.

    Each row names a FORGE, a vanilla or mod reference read out of the
    plugins, and the point and angle the bench stands at beside it. The
    builder (scripts\dev\Build-WoodworkingBenches.py) reads each forge's
    winning record over the whole load order in game\data\last-plugin.json,
    refuses one that is disabled, deleted or has an enable parent, and holds
    each spot clear: the bench and the place its user stands lie on the
    town's navmesh, on ground flat to a few units, and touch no furniture,
    container, door, the place somebody stands at any other bench, or any
    smaller static. game\data\woodworking-benches.json says what it measured
    at each spot. game\tests\test-516-woodworking-benches.js holds this block to
    that file and, on a machine with the game, the file to the plugins.

    The forge is the anchor because the server loads it (a FURN), and
    MoveTo takes a reference into another worldspace only next to a
    reference already there. The offset is the spot less where the server
    has the forge now, so a mod moving a forge moves no bench. The angle is
    set before the move: the fork's SetAngle on an object tells nobody, and
    the move is what streams the bench, with its angle, to people near it.
    The bench ids are kept in benches.json beside the register.
  */
  // Written by scripts\dev\Build-WoodworkingBenches.py from the load order into their
  // table files. game\data\woodworking-benches.json says what was measured at each spot.
  var WOODWORKING_BENCH_BASE = table('WOODWORKING_BENCH_BASE');
  var WOODWORKING_BENCHES = table('WOODWORKING_BENCHES');
  /*
    THE STATIONS THE SERVER STANDS (#6893). game\data\station-sites.json
    measures where each station stands (scripts\dev\Build-StationSites.py),
    and Thornswood-Content.esp places them, except in a cell of a plugin that
    is not one of its masters, or one a mod before it changes, where it
    cannot: North Keep's inn has no cooking station, and North Keep.esp's room
    is such a cell, and Embers XD.esp changes the Windhelm court wizard's
    quarters, where a soul gem bench stands (#4673). Those rows say
    standBy server, and the server stands them here, the way it stands the
    benches: once, at start, with no timer, next to the room's own furniture
    the row names (beside), which the server loads, since MoveTo takes a
    reference into a cell only next to one already there. Skyrim's own
    cooking pot is the base, the pot every inn's cook uses, so the bench
    table (BENCH_BY_BASE) already knows it as a cookpot. The ids are kept
    beside the benches' in benches.json. Build-WoodworkingBenches.py writes
    the table and holds each row's furniture to the load order.
  */
  var STATIONS_THE_SERVER_STANDS = table('STATIONS_THE_SERVER_STANDS');

  // #4302. On Dev only, stand these on the same floor as the tabletop
  // enchanter in QASmoke. Keep their ids with the workstations so that a
  // reload does not renew an exhausted seam, an empty plot or a fishing spot.
  var roomStations = {};
  try {
    if (String((mp.getServerSettings() || {}).thornswoodServer || '').trim().toLowerCase() === 'dev') {
      var roomStation = function (base, kind, x, y, turn, height) {
        return { base: base, kind: kind, beside: '101972:Skyrim.esm', cell: '32ae7:Skyrim.esm',
                 pos: [x, y, 6976 + (height || 0)], angle: turn || 0 };
      };
      roomStations.roomIron = roomStation('10dcc9:Skyrim.esm', 'iron seam', 448, 2048);
      roomStations.roomLeek = roomStation('bb952:Skyrim.esm', 'leek', 1216, 2048);
      roomStations.roomFishing = roomStation('806:ccBGSSSE001-Fish.esm', 'fishing supplies', 2048, 2048);
      // One plot per field crop. The apple trees are wider than the aisle.
      roomStations.roomCabbage = roomStation('bcf48:Skyrim.esm', 'cabbage', 448, 2304);
      roomStations.roomPotato = roomStation('bcf47:Skyrim.esm', 'potato', 448, 1792);
      roomStations.roomGourd = roomStation('be3e6:Skyrim.esm', 'gourd', 832, 1792);
      roomStations.roomCarrot = roomStation("1503ff:JK's Whiterun's Outskirts.esp", 'carrot', 832, 2352);
      roomStations.roomWheat = roomStation('bb953:Skyrim.esm', 'wheat', 1088, 2048);
      roomStations.roomYam = roomStation('206e8:Dragonborn.esm', 'ash yam', 1344, 2048);
      roomStations.roomTomato = roomStation("18d5d7:JK's Whiterun's Outskirts.esp", 'tomato', 1536, 2048);
      // Face the open aisle. The oven and bench fit on opposite sides of
      // the old pot. The loom fits between the tabletop stations.
      roomStations.roomOven = roomStation('283f:HearthFires.esm', 'oven', 1116, 1915, 180);
      roomStations.roomWood = roomStation(WOODWORKING_BENCH_BASE, 'woodworking bench', 1338, 1838, 180);
      roomStations.roomLoom = roomStation('801:MoreCraftableEquipment.esp', 'loom', 1338, 2216);
      // Skyrim.esm 16bd4 pairs this Riften partition with its swinging
      // door at the same point. Two 256-wide panels close the south side.
      roomStations.roomFrame = roomStation('9cdce:Skyrim.esm', 'door frame', 2624, 2272, 90);
      roomStations.roomDoor = roomStation('a56ff:Skyrim.esm', 'house door', 2624, 2272, 270);
      roomStations.roomSide = roomStation('9cd7c:Skyrim.esm', 'west panel', 2752, 2144);
      roomStations.roomWall = roomStation('9cd7c:Skyrim.esm', 'east panel', 3008, 2144);
      roomStations.roomBed = roomStation('30091:Skyrim.esm', 'single bed', 2960, 2280);
      var offset = boxOffset(270);
      roomStations.roomBoard = roomStation(BOARD_BASE_DESC, 'notice board', 2988, 1888, 270);
      roomStations.roomBox = roomStation(BOX_BASE_DESC, 'drop box', 2988 + offset[0], 1888 + offset[1], 270, offset[2]);
    }
  } catch (e) { plog('stations: could not read the Dev setting:', e); }

  function benchBookPath() {
    var path = require('path');
    return path.join(path.dirname(registerPath()), 'benches.json');
  }

  function loadBenchRefs() {
    var out = {};
    var raw = benchRead.doc;
    if (!raw || typeof raw !== 'object') { return out; }
    var tables = [WOODWORKING_BENCHES, STATIONS_THE_SERVER_STANDS, roomStations];
    for (var t = 0; t < tables.length; t++) {
      for (var site in tables[t]) {
        if (!Object.prototype.hasOwnProperty.call(tables[t], site)) { continue; }
        var id = Number(raw[site]) >>> 0;
        // The engine can drop a saved station when its plugin leaves (#9569).
        // Ask whether it survived before reading its base. Placement still
        // checks the base in case a different object now holds the same ID.
        if (id && mp.hasForm(id)) { out[site] = id; }
      }
    }
    // The dragon claws (dragon-claws.ts, #8492) and a world event's things
    // (world-events.ts, #10494) are stood after this block loads, so what
    // they stand is kept by its name.
    for (var name in raw) {
      if (/^(claw|event):/.test(name) && Number(raw[name]) >>> 0) { out[name] = Number(raw[name]) >>> 0; }
    }
    return out;
  }

  function saveBenchRefs() {
    try {
      storeWrite(benchBookPath(), JSON.stringify(benchRefs, null, 1), benchRead);
    } catch (e) {
      plog('benches: could not write', benchBookPath() + ':', e);
    }
  }

  var benchRead = storeRead(benchBookPath(), 'bench');
  var benchRefs = loadBenchRefs();

  function roomFixture(site, id) {
    var s = roomStations && roomStations[site];
    return !!(s && id >= 0xff000000 && benchRefs && id === benchRefs[site] && refStands(id, s.base, s.cell));
  }

  function roomDoorDesc() {
    var door = benchRefs && benchRefs.roomDoor;
    return roomFixture('roomDoor', door) ? mp.getDescFromId(door) : '';
  }

  /* Stand this site's bench where WOODWORKING_BENCHES says. Answers whether it stands. */
  function standBench(site) {
    var s = WOODWORKING_BENCHES[site];
    if (!s) { return false; }
    var forge = 0;
    try { forge = mp.getIdFromDesc(s.forge) >>> 0; } catch (e) { forge = 0; }
    var at = '';
    try { at = forge ? String(mp.get(forge, 'worldOrCellDesc') || '') : ''; } catch (e2) { at = ''; }
    if (!forge || at !== s.cell) {
      plog('benches: nothing to stand', site + '\'s woodworking bench next to:', 'the forge', s.forge,
           'is not in', s.cell, '(the server has it in', (at || 'no cell') + ')');
      return false;
    }
    var id = benchRefs[site] || 0;
    if (refAt(id, WOODWORKING_BENCH_BASE, s.cell, s.pos, s.angle)) { return true; }
    try {
      if (!refStands(id, WOODWORKING_BENCH_BASE, '')) {
        var base = placedBase(WOODWORKING_BENCH_BASE);
        if (!base) { plog('benches: the woodworking bench record is not in the load order'); return false; }
        id = mp.place(base);
      }
      refCall('SetAngle', id, [0, 0, s.angle]);
      moveOnto(id, forge, s.pos);
    } catch (e3) {
      plog('benches: could not stand', site + '\'s woodworking bench:', e3);
      return false;
    }
    benchRefs[site] = id;
    saveBenchRefs();
    plog('benches: stood', site + '\'s woodworking bench', Number(id).toString(16), 'in', s.cell, 'at',
         s.pos.join(','), 'turned', s.angle, 'beside the forge', s.forge);
    return true;
  }

  /*
    Stand this station where STATIONS_THE_SERVER_STANDS says, or where row
    does: the same fields, for a thing another block stands (dragon-claws.ts).
    Its angle is a turn about the upright, or all three angles for a thing
    that lies tilted. Answers whether it stands.
  */
  function standStation(site, row) {
    var s = row || roomStations[site] || STATIONS_THE_SERVER_STANDS[site];
    if (!s) { return false; }
    var angle = Array.isArray(s.angle) ? s.angle : [0, 0, s.angle];
    var nextTo = 0;
    try { nextTo = mp.getIdFromDesc(s.beside) >>> 0; } catch (e) { nextTo = 0; }
    var at = '';
    try { at = nextTo ? String(mp.get(nextTo, 'worldOrCellDesc') || '') : ''; } catch (e2) { at = ''; }
    if (!nextTo || at !== s.cell) {
      plog('stations: nothing to stand', site + '\'s', s.kind, 'next to:', 'the furniture', s.beside,
           'is not in', s.cell, '(the server has it in', (at || 'no cell') + ')');
      return false;
    }
    var id = benchRefs[site] || 0;
    if (roomStations[site] && id < 0xff000000) { id = 0; }
    if (refAt(id, s.base, s.cell, s.pos, angle)) { return true; }
    try {
      if (!refStands(id, s.base, roomStations[site] ? s.cell : '')) {
        var base = placedBase(s.base);
        if (!base) { plog('stations: the', s.kind, 'record', s.base, 'is not in the load order'); return false; }
        id = mp.place(base);
      }
      refCall('SetAngle', id, angle);
      moveOnto(id, nextTo, s.pos);
    } catch (e3) {
      plog('stations: could not stand', site + '\'s', s.kind + ':', e3);
      return false;
    }
    benchRefs[site] = id;
    saveBenchRefs();
    plog('stations: stood', site + '\'s', s.kind, Number(id).toString(16), 'in', s.cell, 'at',
         s.pos.join(','), 'turned', angle[2], 'beside', s.beside);
    return true;
  }

  /* Which thing of standStation this reference is, by its site, or ''. */
  function stationOf(id) {
    var want = Number(id) >>> 0;
    return Object.keys(benchRefs).find(function (site) { return want && (Number(benchRefs[site]) >>> 0) === want; }) || '';
  }

  /* Takes a thing standStation stood out of the world, for a block that stands it only for a while (world-events.ts). */
  function takeStation(site) {
    var id = benchRefs[site] || 0;
    if (!id) { return; }
    try { refCall('Delete', id, []); } catch (e) { plog('stations: could not take', site, 'out of the world:', e); return; }
    delete benchRefs[site];
    saveBenchRefs();
  }

  /* Every woodworking bench, and every station the server stands, where it should be, once, at start. */
  function standBenches() {
    for (var site in WOODWORKING_BENCHES) {
      if (!Object.prototype.hasOwnProperty.call(WOODWORKING_BENCHES, site)) { continue; }
      standBench(site);
    }
    for (var station in STATIONS_THE_SERVER_STANDS) {
      if (!Object.prototype.hasOwnProperty.call(STATIONS_THE_SERVER_STANDS, station)) { continue; }
      standStation(station);
    }
    Object.keys(roomStations).forEach(function (site) { standStation(site); });
    var b = roomStations.roomBoard;
    if (b && roomFixture('roomBoard', benchRefs.roomBoard) && roomFixture('roomBox', benchRefs.roomBox)) {
      boards[ROOM_BOARD] = { testRoom: true, ref: benchRefs.roomBoard, boxRef: benchRefs.roomBox,
                            cell: b.cell, pos: b.pos, facing: 90, where: 'Test room' };
    }
  }

  /*
    E ON A BOARD OR ITS BOX, answered by the server (#2516, #2298). The board
    opens the board's panel for the one who pressed it, and the box the box's;
    never the other. Answers 'board', 'box' or '' for anything else.
  */
  var BOARD_OPEN_PROPERTY = 'thornswoodBoardOpen';
  try {
    mp.makeProperty(BOARD_OPEN_PROPERTY, {
      isVisibleByOwner: true, isVisibleByNeighbors: false,
      updateOwner: [
        '(function(){',
        '  try {',
        '    var v = ctx.value;',
        '    if (!v || typeof v !== "object") { return; }',
        '    var st = ctx.state;',
        '    if (!st || st.thornswoodBoardOpenAt === v.at) { return; }',
        '    st.thornswoodBoardOpenAt = v.at;',
        '    ctx.sp.browser.executeJavaScript("(function(){try{if(window.thornswoodBoard){window.thornswoodBoard.open();}}catch(e){}})();");',
        '  } catch (e) { }',
        '})();'
      ].join('\n'),
      updateNeighbor: ''
    });
  } catch (e) { /* made by an earlier load. harmless. */ }
  var boardOpenedAt = 0;

  function boardActivated(refrId, actorId) {
    var id = Number(refrId) >>> 0;
    if (!id) { return ''; }
    var pid = 0;
    try { pid = Number(mp.get(actorId, 'profileId')) || 0; } catch (e) { pid = 0; }
    for (var hold in boards) {
      if (!Object.prototype.hasOwnProperty.call(boards, hold)) { continue; }
      var b = boards[hold];
      if ((Number(b.ref) >>> 0) === id) {
        refreshPanel(actorId);
        boardOpenedAt = Math.max(Date.now(), boardOpenedAt + 1);
        try { mp.set(actorId, BOARD_OPEN_PROPERTY, { at: boardOpenedAt }); } catch (e2) { }
        return 'board';
      }
      if ((Number(b.boxRef) >>> 0) === id) {
        dropboxCmd(['/dropbox', 'open'], actorId, pid, function () { });
        return 'box';
      }
    }
    return '';
  }

  /*
    ---------------------------------------------------------- the boards

    Twenty gold to post a notice, which is read only; thirty for a job, which
    goes on the taker's list. The fee is counted on the hold's ledger, and
    never goes in the drop box (#2298).

    THE BOARD IS NOT A PLACE YET AND THAT IS SAID OUT LOUD. The design puts one
    outside each keep, at our own records at our own coordinates, and neither
    the records nor the coordinates exist. So the words work wherever the hold
    has a ledger, and the board becomes the place to say them the day it is
    placed. The alternative was a placeholder coordinate nobody could stand at.
  */
  function admitPackDebit(actor, change) {
    var merchants = g.__thornswoodMerchantTrade;
    return merchants ? merchants.withQuestInventoryMutation(actor, change) : null;
  }

  // -- pack first (#4901), begin --
  /*
    Write the intent before taking from a pack. The engine saves the
    inventory and an operation marker together. The receipt identifies the
    character and sequence, and the marker identifies the specific debit.
    This register keeps one pending debit and one fixed-size marker per
    character. Only a later admitted debit can replace the marker after the
    earlier intent has finished. Completion replaces the durable intent
    with the finished register state before making that state visible.
  */
  function packFirst(mp, book, keep, landers, tell, markerField, commit, nextMarker, admit) {
    var registered = false;
    try {
      mp.makeProperty(markerField, {
        isVisibleByOwner: false, isVisibleByNeighbors: false, updateOwner: '', updateNeighbor: ''
      });
      registered = true;
    } catch (err) { tell(0, '', err); }

    function sequenceOf(receipt, who) {
      var doc = JSON.parse(receipt);
      if (doc === null) { return 0; }
      if (!doc || doc.actor !== who.desc || doc.profile !== who.profileId ||
          !Number.isSafeInteger(doc.sequence) || doc.sequence < 1) {
        throw new Error('the pack receipt belongs to a different character or has an invalid sequence');
      }
      return doc.sequence;
    }
    function ready() {
      return registered && ['compareAndSetInventoryAndProperty', 'getInventoryReceipt',
        'getSavedInventoryReceipt', 'getActorRuntimeIdentity', 'getNpcAIState',
        'getDescFromId', 'getIdFromDesc', 'get'].every(function (k) { return typeof mp[k] === 'function'; });
    }
    function person(actorId) {
      var ai = mp.getNpcAIState(actorId);
      var desc = mp.getDescFromId(actorId);
      var runtime = mp.getActorRuntimeIdentity(actorId);
      if (!ai || ai.isHuman !== true || !Number.isInteger(ai.profileId) || ai.profileId < 1 ||
          !Number.isSafeInteger(ai.lifeGeneration) || ai.lifeGeneration < 0 ||
          typeof desc !== 'string' || !desc || typeof runtime !== 'string' || !/^[1-9][0-9]{0,19}$/.test(runtime)) {
        return null;
      }
      return { desc: desc, profileId: ai.profileId, life: ai.lifeGeneration, runtime: runtime };
    }
    function validMarker(value) {
      return typeof value === 'string' && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(value);
    }
    function readMarker(id) {
      var value = mp.get(id, markerField);
      if (value == null || validMarker(value)) { return value == null ? null : value; }
      throw new Error('the pack debit marker is invalid');
    }
    function sameOwner(row, who) {
      return row && row.human && row.human.desc === who.desc && row.human.profileId === who.profileId;
    }
    function wellFormed(row) {
      return !!row && Object.prototype.hasOwnProperty.call(landers, row.kind) &&
        !!row.human && typeof row.human.desc === 'string' && Number.isInteger(row.human.profileId) &&
        row.human.profileId > 0 && Number.isSafeInteger(row.human.life) && row.human.life >= 0 &&
        Number.isSafeInteger(row.sequence) && row.sequence > 0 && validMarker(row.marker) &&
        (row.previousMarker === null || validMarker(row.previousMarker)) && Array.isArray(row.taken);
    }
    function settleOne(row) {
      if (!wellFormed(row)) { return ''; }
      var id = mp.getIdFromDesc(row.human.desc) >>> 0;
      if (!id) { return ''; }
      var who = person(id);
      if (!who || !sameOwner(row, who)) { return ''; }
      var mark = readMarker(id);
      var saved = sequenceOf(mp.getSavedInventoryReceipt(id), who);
      var live = sequenceOf(mp.getInventoryReceipt(id), who);
      if (mark === row.marker && saved >= row.sequence && live >= saved) {
        return commit(landers[row.kind], row, true, id);
      }
      if (mark === row.previousMarker && who.life === row.human.life && live === saved && saved >= row.sequence - 1) {
        return commit(landers[row.kind], row, false, id);
      }
      return '';
    }
    function begin(actorId, cut, kind, data) {
      if (!ready()) { return { why: 'That is not running on this server. Nothing was taken.' }; }
      try {
        var admitted = admit(actorId, function (owner, stillActive) {
          return { debit: beginAdmitted(actorId, cut, kind, data, owner, stillActive) };
        });
        if (admitted && admitted.debit) { return admitted.debit; }
      } catch (e) {
        tell(0, '', e);
      }
      return { why: 'Your pack is busy or could not be checked. Nothing was taken.' };
    }
    function beginAdmitted(actorId, cut, kind, data, owner, stillActive) {
      var who, receipt, before, previousMarker, sequence, marker;
      try {
        who = person(actorId);
        if (!who || !owner || owner.desc !== who.desc || owner.profileId !== who.profileId || !stillActive()) {
          return { why: 'Your pack owner could not be verified. Nothing was taken.' };
        }
        if (book().some(function (row) { return sameOwner(row, who); })) {
          return { why: 'The server is still writing down your last take. Nothing was taken.' };
        }
        receipt = mp.getInventoryReceipt(actorId);
        if (mp.getSavedInventoryReceipt(actorId) !== receipt) {
          return { why: 'Your pack is still being saved after your last change. Try again in a moment. Nothing was taken.' };
        }
        sequence = sequenceOf(receipt, who) + 1;
        if (!Number.isSafeInteger(sequence)) { throw new Error('the pack receipt sequence is exhausted'); }
        previousMarker = readMarker(actorId);
        marker = nextMarker();
        var inv = mp.get(actorId, 'inventory');
        before = JSON.parse(JSON.stringify((inv && inv.entries) || []));
      } catch (e) {
        tell(0, '', e);
        return { why: 'Your pack could not be read. Nothing was taken.' };
      }
      var out = cut(JSON.parse(JSON.stringify(before)));
      if (typeof out === 'string') { return { why: out }; }
      var row = { kind: kind, data: data, human: { desc: who.desc, profileId: who.profileId, life: who.life },
                  sequence: sequence, marker: marker, previousMarker: previousMarker, taken: out.taken, at: Date.now() };
      if (!validMarker(marker) || marker === previousMarker) {
        return { why: 'The server could not identify that debit. Nothing was taken.' };
      }
      var rows = book();
      rows.push(row);
      if (!keep()) {
        rows.splice(rows.indexOf(row), 1);
        return { why: 'The server could not write that down. Nothing was taken.' };
      }
      if (!stillActive()) { return { line: '' }; }
      if (globalThis.__thornswoodPurse) { globalThis.__thornswoodPurse.about(actorId, kind, data && data.from); }
      try {
        mp.compareAndSetInventoryAndProperty(actorId, { entries: before }, receipt, { entries: out.entries },
          sequence, who.profileId, { name: markerField, expected: previousMarker, replacement: marker,
                                   expectedLifeGeneration: who.life, expectedRuntimeIdentity: who.runtime });
      } catch (e2) {
        tell(0, '', e2);
      }
      try { return { line: settleOne(row) }; }
      catch (e3) {
        tell(0, '', e3);
        return { line: '' };
      }
    }
    function settle() {
      if (!ready()) { return; }
      var rows = book().slice();
      for (var i = 0; i < rows.length; i++) {
        var line = '';
        try { line = settleOne(rows[i]); }
        catch (e) { tell(0, '', e); }
        if (line) { tell(rows[i].human.profileId, line); }
      }
    }
    return { begin: begin, settle: settle, settleRow: settleOne, ready: ready };
  }
  // -- pack first (#4901), end --

  /* A whole count of gold out of one stack: { entries, taken } or the refusal. */
  function goldCut(amount, refusal) {
    return function (entries) {
      if(amount===0)return {entries:entries,taken:[]};
      for (var i = 0; i < entries.length; i++) {
        var e = entries[i];
        if (e && e.baseId === GOLD_ID && (Number(e.count) || 0) >= amount) {
          e.count -= amount;
          if (e.count <= 0) { entries.splice(i, 1); }
          return { entries: entries, taken: [{ baseId: GOLD_ID, count: amount }] };
        }
      }
      return refusal;
    };
  }

  /* The debits the register holds: takes armed and not yet landed or let go (#4901). */
  function loadDebits() {
    var raw = registerRead.doc;
    var list = (raw && Array.isArray(raw.debits)) ? raw.debits : [];
    if (list.length) { plog('read', list.length, 'take(s) out of a pack waiting on its save'); }
    return list;
  }

  /* A line to a person in the world, from a debit that landed or let go without them asking. */
  function tellPerson(pid, line, err) {
    if (err) { plog('a take out of a pack:', err); return; }
    var to = onlineActorOf(Number(pid));
    if (!to || !line) { return; }
    try { notify(to, line); } catch (e) { plog('could not show', Number(to).toString(16), 'a line:', e); }
    try { say(to, line); } catch (e2) { plog('could not say a line to', Number(to).toString(16) + ':', e2); }
    refreshPanel(to);
  }

  function commitPackDebit(land, row, paid) {
    var original = { claims: claims, arrears: arrears, funds: funds, notices: notices,
                     dropbox: dropbox, owing: owing, debits: debits, rideJourneys: rideJourneys, courtBook: courtBook };
    var draft = JSON.parse(JSON.stringify(original));
    claims = draft.claims;
    arrears = draft.arrears;
    funds = draft.funds;
    notices = draft.notices;
    dropbox = draft.dropbox;
    owing = draft.owing;
    rideJourneys = draft.rideJourneys;
    courtBook = draft.courtBook;
    debits = debits.filter(function (debit) { return debit !== row; });
    var committed = false;
    try {
      var line = land(JSON.parse(JSON.stringify(row)), paid);
      committed = save(true);
      return committed ? line : '';
    } finally {
      if (!committed) {
        claims = original.claims;
        arrears = original.arrears;
        funds = original.funds;
        notices = original.notices;
        dropbox = original.dropbox;
        owing = original.owing;
        rideJourneys = original.rideJourneys;
        courtBook = original.courtBook;
        debits = original.debits;
      }
    }
  }

  /* A marker for a take, and the name of a row owed into a pack (#4258). */
  var newId = require('crypto').randomUUID;
  var packs = packFirst(mp, function () { return debits; }, function () { return save(true); }, {
    'box-gold': landBoxGold,
    'box-left': landBoxLeft,
    'fare': landFare,
    'post': landPost,
    'letter': landLetter,
    'haul': landHaul,
    'parcel': landParcel,
    'parcel-hand': landParcelHand,
    'owed': landOwed,
    // Firewood for a place's weekly upkeep (#4564).
    'upkeep': landUpkeep
  }, tellPerson, 'thornswoodPropertyDebit', commitPackDebit, newId, admitPackDebit);

  if (g.__thornswoodPackTimer) { try { clearInterval(g.__thornswoodPackTimer); } catch (e) { plog('the old pack timer would not stop:', e); } }
  g.__thornswoodPackTimer = setInterval(
    guard('packTick', packTick), 1000);

  /*
    ------------------------------------------- OWED INTO A PACK (#4258)

    A payout is two stores: the register says the gold or the thing is no
    longer held (the box row down, the ledger down, the post's pay at 0),
    and the pack gets it. The engine saves the pack with the character,
    later, and the register is written now, so a payout that wrote the pack
    first and the register second paid twice whenever the register's write
    failed or the server stopped before it: the pack was saved with the
    gold, the register came back still holding it, and it was paid again.

    So nothing writes a payout into a pack any more. What the register
    stops holding becomes, in the same register and the same write, a row
    owed to that profile: owing[profile] is a list of { id, entries, line }.
    The register can never hold it twice, whenever it is written, because
    the row and the change that made it are one object. payOwed takes the
    rows into a pack through packFirst, the step every take out of a pack
    uses (#4901): the debit row for the credit is written durably first,
    then the pack and its marker together, and landOwed takes the rows off
    the register only once the engine says the pack was saved with that
    marker. A pack that was not saved with it lands nothing, the rows stay
    owed, and the next tick pays them. Either way the gold is in exactly one
    place: owed in the register, or in the pack.
  */
  function owe(profileId, entry, line) {
    var pid = Math.floor(Number(profileId)) || 0;
    var count = Math.floor(Number(entry && entry.count)) || 0;
    if (!(pid > 0) || !(count > 0) || !propertyBase(entry.baseId)) { return false; }
    var row = JSON.parse(JSON.stringify(entry));
    row.count = count;
    oweRow(pid, [row], line);
    return true;
  }
  function oweRow(pid, entries, line) {
    var key = String(pid), row = { id: newId(), entries: entries, line: String(line || '') };
    if (!Object.prototype.hasOwnProperty.call(owing, key)) { owing[key] = []; }
    owing[key].push(row);
    return row;
  }

  /* Rebuilt field by field, the same discipline as the rest of the register. */
  function loadOwing() {
    var raw = registerRead.doc && registerRead.doc.owing;
    var out = {};
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) { return out; }
    var rows = 0;
    for (var k in raw) {
      if (!Object.prototype.hasOwnProperty.call(raw, k) || !/^[1-9][0-9]{0,15}$/.test(k) || !Array.isArray(raw[k])) { continue; }
      var list = [];
      for (var i = 0; i < raw[k].length; i++) {
        var r = raw[k][i];
        if (!r || typeof r.id !== 'string' || !r.id || !Array.isArray(r.entries)) { continue; }
        var entries = r.entries.filter(function (e) {
          return e && typeof e === 'object' && propertyBase(e.baseId) &&
                 Number.isInteger(e.count) && e.count > 0;
        });
        if (entries.length) { list.push({ id: r.id, entries: entries, line: String(r.line || '') }); }
      }
      if (list.length) { out[k] = list; rows += list.length; }
    }
    if (rows) { plog('read', rows, 'payout(s) owed into a pack'); }
    return out;
  }

  /* What is owed, added to a pack's entries: gold onto the first stack of it, a thing as its own entry. */
  function giveCut(rows) {
    return function (entries) {
      for (var r = 0; r < rows.length; r++) {
        for (var j = 0; j < rows[r].entries.length; j++) {
          var give = JSON.parse(JSON.stringify(rows[r].entries[j]));
          var put = false;
          if (Number(give.baseId) === GOLD_ID) {
            for (var i = 0; i < entries.length && !put; i++) {
              var e = entries[i];
              if (e && e.baseId === GOLD_ID) { e.count = (Number(e.count) || 0) + give.count; put = true; }
            }
          }
          if (!put) { entries.push(give); }
        }
      }
      return { entries: entries, taken: [] };
    };
  }

  /* The owed rows a pack was saved with come off the register. Answers their lines, for whoever they were owed to. */
  function landOwed(row, landed) {
    if (!landed) { return ''; }
    var key = String(row.data.pid);
    var paid = {};
    row.data.ids.forEach(function (id) { paid[id] = true; });
    var list = Object.prototype.hasOwnProperty.call(owing, key) ? owing[key] : [];
    var left = list.filter(function (r) { return !paid[r.id]; });
    if (left.length) { owing[key] = left; } else { delete owing[key]; }
    return row.data.lines.filter(Boolean).join(' ');
  }

  /* The gold somebody is owed and does not have yet, for their Purse page. */
  function owedGold(pid) {
    var list = Object.prototype.hasOwnProperty.call(owing, String(pid)) ? owing[String(pid)] : [];
    return list.reduce(function (out, row) {
      row.entries.forEach(function (e) { if (Number(e.baseId) === GOLD_ID) { out.push({ gold: e.count, from: '' }); } });
      return out;
    }, []);
  }

  /* Everything owed to somebody in the world, into their pack, one take at a time. */
  function payOwed() {
    if (!packs.ready()) { return; }
    var keys = Object.keys(owing);
    for (var k = 0; k < keys.length; k++) {
      var list = owing[keys[k]];
      if (!Array.isArray(list) || !list.length) { continue; }
      var to = onlineActorOf(Number(keys[k]));
      if (!to) { continue; }
      var rows = [];
      list.forEach(function (row) {
        var entries = row.entries.map(recoverPropertyItem);
        if (entries.every(Boolean)) { rows.push({ id: row.id, entries: entries, line: row.line }); }
      });
      if (!rows.length) { continue; }
      var r = packs.begin(to, giveCut(rows), 'owed', {
        pid: Number(keys[k]),
        ids: rows.map(function (x) { return x.id; }),
        lines: rows.map(function (x) { return x.line; })
      });
      if (r.line) { tellPerson(Number(keys[k]), r.line); }
    }
  }

  function packTick() {
    packs.settle();
    payOwed();
  }

  /*
    A letter's held pay, or a job's reward (#2554), out of its hold's ledger
    and owed into one pack (#4258), in the same register. A haul's is
    handHaul's. Answers what was paid, 0 when nothing is held, or -1 when it
    could not be paid and nothing changed. n.pay goes to 0 once paid, so it
    is paid once.

    THE LEDGER PAYING OUT (#1374). A fee comes out of a pack through goldCut and
    the fee is counted on the hold's ledger. This is the other half
    docs/systems/gold.md describes: the same count comes off that ledger and
    is owed into a pack, so the coin was already in the world, and packs
    plus ledgers plus what is owed add up to the same after.
  */
  function payHeld(hold, n, actorId) {
    var amount = (n && n.job && !n.haul) ? (Math.floor(Number(n.pay)) || 0) : 0;
    if (!(amount > 0)) { return 0; }
    if ((Number(funds[hold]) || 0) < amount) {
      plog('a letter in', hold, 'holds', amount, 'and the ledger has only', funds[hold], '; nothing paid');
      return -1;
    }
    if (!owe(profileOf(actorId), { baseId: GOLD_ID, count: amount }, '')) { return -1; }
    funds[hold] = (Number(funds[hold]) || 0) - amount;
    n.pay = 0;
    n.paid = amount;
    return amount;
  }

  /* What anybody but the person it is for reads of a letter: who it is for. */
  function sealed(n) {
    return 'A sealed ' + (n.parcel ? 'parcel' : 'letter') + ' for ' + (n.to || 'somebody');
  }

  /*
    A LETTER IS FOR ONE CHARACTER (#4834). Patrick, 30 Nov: a sealed letter
    goes to one chosen character, delivery to anybody else is refused, and
    the courier is paid only for the right delivery. A name could not do
    that: two characters can carry the same name, and a letter for Lydia
    went to any Lydia, who read the sealed words while the courier was paid.
    So the sender picks the character the way a Jarl picks an office
    holder, by its profile id, and the letter keeps that id (toPid) beside
    the name it had then (to), which is what the wall says.

    The pick is from the sender's friends (#7476): the characters whose
    names they know. A list of everybody in the world would tell a
    stranger's name, and a name nobody knows is not one to write on a
    letter. A friend who is not in the world can be written to; the courier
    finds them when they are.
  */
  function letterAddressee(actorId, pid) {
    var soc = g.__thornswoodSocial;
    if (!soc || !soc.read || !Number.isSafeInteger(pid) || pid < 1) { return null; }
    var s = null;
    try { s = soc.read(actorId); } catch (e) { s = null; }
    var row = s && s.friends && Object.prototype.hasOwnProperty.call(s.friends, String(pid)) ? s.friends[String(pid)] : null;
    if (!row) { return null; }
    // Their name now when they are in the world (#1695): a friend on a new character keeps the profile.
    var a = soc.actorForProfile ? soc.actorForProfile(pid) : 0;
    var name = a ? soc.nameOfPerson(a) : String(row.name || '');
    name = name.trim().slice(0, 60);
    return name ? { pid: pid, name: name } : null;
  }

  /* Who a letter on this board may be for, for the panel's pick: the sender's friends, by name. */
  function letterAddressees(actorId) {
    var soc = g.__thornswoodSocial;
    var s = null;
    try { s = soc && soc.read ? soc.read(actorId) : null; } catch (e) { s = null; }
    var out = [];
    if (!s || !s.friends) { return out; }
    for (var k in s.friends) {
      if (!Object.prototype.hasOwnProperty.call(s.friends, k)) { continue; }
      var who = letterAddressee(actorId, Number(k));
      if (who) { out.push(who); }
    }
    out.sort(function (x, y) { return x.name < y.name ? -1 : x.name > y.name ? 1 : x.pid - y.pid; });
    return out;
  }

  /*
    THE LINE A POST ARRIVES ON (#2554). The board panel's Pin a note sends

        /notice <title> :: <body>
        /job <reward> <title> :: <body>

    with the separator the journal's pages use. The chat socket carries one
    line, so the page sends a newline in the body as a backslash and n, a
    backslash as two, and a colon in the title as a backslash and a colon.
    So the first :: on the line is always the separator, and every character
    somebody wrote comes back here as they wrote it, apart from runs of
    spaces, which every line loses on the way (dispatch splits on them).
    Answers { title, body }, trimmed; the title is one line.
  */
  function postWords(line) {
    function unslash(s) {
      var out = '';
      for (var i = 0; i < s.length; i++) {
        var c = s.charAt(i);
        var d = s.charAt(i + 1);
        if (c === '\\' && (d === 'n' || d === '\\' || d === ':')) {
          out += d === 'n' ? '\n' : d;
          i++;
          continue;
        }
        out += c;
      }
      return out;
    }
    var all = String(line || '');
    var cut = all.indexOf('::');
    var head = cut < 0 ? all : all.slice(0, cut);
    return {
      title: unslash(head).replace(/\s+/g, ' ').trim(),
      body: cut < 0 ? '' : unslash(all.slice(cut + 2)).trim()
    };
  }

  /* A business somebody may post for: the ones whose price list they keep. */
  function postsFor(profileId, id) {
    if (!id || !g.__thornswoodBooks) { return null; }
    return g.__thornswoodBooks.priceLists(profileId).filter(function (b) { return b.id === id; })[0] || null;
  }

  // extra: how many days a proclamation lasts, whether a bounty is for them
  // alive, or the business a job is posted for.
  function postExact(kind, reward, title, body, expectedHold, actorId, profileId, toProfile, extra) {
    var days = extra;
    if (kind === 'proclamation') {
      var hold = boardHere(actorId);
      if (hold !== expectedHold || !(isCourtOf(profileId, hold) || isJarlOf(profileId, hold)) || [0, 7, 30].indexOf(days) < 0) {
        toProfile(profileId, 'Only the court of this hold sets proclamations.'); return true;
      }
      var result = officePost(hold, (boards[hold].where || hold) + ' Court', title, body, days, { pid: profileId, name: personName(actorId) });
      if (!result.ok) { toProfile(profileId, result.why); } refreshPanel(actorId); return true;
    }
    if ((kind !== 'notice' && kind !== 'job' && kind !== 'wanted') || !Number.isSafeInteger(reward) || reward < 0 ||
        (kind === 'notice' && reward !== 0) || typeof title !== 'string' || typeof body !== 'string') {
      toProfile(profileId, 'That post request is invalid. Nothing was posted or taken.');
      return true;
    }
    // Same authoritative location, size, fee, reward and pack-first landing.
    // Only the legacy command boundary unescapes or normalizes text. A wanted
    // poster (#4565) is a job: the same fee and a reward held the same way.
    return post([kind === 'notice' ? '/notice' : '/job', String(reward)], actorId, profileId, toProfile,
                kind !== 'notice', {title:title,body:body,hold:expectedHold,wanted:kind === 'wanted',alive:kind === 'wanted' && extra === true,
                                    business:kind === 'job' && extra ? String(extra) : ''});
  }

  function post(parts, actorId, profileId, toProfile, isJob, exactWords) {
    /*
      AT THE BOARD, because that is what makes it a board rather than a
      command. It is the same rule as claiming at a door: the place is the
      thing that makes it real, and a notice posted from the other side of
      Skyrim is a text message.
    */
    var hold = boardHere(actorId);
    if (!hold) {
      toProfile(profileId, 'Stand at a hold\'s notice board to put something on it.');
      return true;
    }
    if (exactWords && exactWords.hold !== hold) {
      toProfile(profileId, 'You are at a different notice board. Nothing was posted or taken.');
      return true;
    }
    /*
      A JOB HAS A REWARD (#2554). Patrick, 15 Oct: posting a job takes the
      reward and the board fee together; the reward is held for whoever does
      the job, the way a haul's pay is held, and the fee is the board's. So
      the reward is a whole number of gold above nothing, read before
      anything is taken.
    */
    var reward = 0;
    var from = 1;
    if (isJob) {
      var first = String((parts && parts[1]) || '').trim();
      reward = /^\d+$/.test(first) ? Number(first) : 0;
      if (!(reward > 0) || !Number.isSafeInteger(reward)) {
        toProfile(profileId, (exactWords && exactWords.wanted ? 'A bounty' : 'A job\'s reward') +
                  ' is a whole number of gold, above nothing. Nothing was taken.');
        return true;
      }
      from = 2;
    }
    var words = exactWords || postWords((parts && parts.length > from) ? parts.slice(from).join(' ') : '');
    var wanted = !!(isJob && exactWords && exactWords.wanted);
    var what = wanted ? 'the wanted poster' : (isJob ? 'the job' : 'the notice');
    if (!words.title.trim()) {
      toProfile(profileId, 'Give ' + what + ' a title. Nothing was taken.');
      return true;
    }
    if (words.title.length > POST_TITLE_CHARS) {
      toProfile(profileId, 'A title is up to ' + POST_TITLE_CHARS + ' characters. That one is ' +
                words.title.length + '. Nothing was taken.');
      return true;
    }
    if (!words.body.trim()) {
      toProfile(profileId, wanted ? 'Say who is wanted, and for what. Nothing was taken.'
                                  : (isJob ? 'Say what the job is. Nothing was taken.'
                                           : 'Say what the notice says. Nothing was taken.'));
      return true;
    }
    if (words.body.length > POST_BODY_CHARS) {
      toProfile(profileId, 'What ' + what + ' says is up to ' + POST_BODY_CHARS + ' characters. That is ' +
                words.body.length + '. Nothing was taken.');
      return true;
    }
    // A job in a business's name is still paid by the person at the board: a
    // group's coffer opens only at its own chest (Patrick, 21 Dec).
    var business = exactWords && exactWords.business ? postsFor(profileId, exactWords.business) : null;
    if ((business || wanted) && hold === 'testroom') {
      toProfile(profileId, 'Use a town board for businesses and bounties. Nothing was taken.');
      return true;
    }
    if (exactWords && exactWords.business && !business) {
      toProfile(profileId, 'You cannot post for that business. Nothing was taken.');
      return true;
    }
    // A wanted poster is the law's word, so only a Guard pins one, in the
    // hold's name (Patrick, 21 Dec, #9817).
    if (wanted && !isGuard(profileId, hold)) {
      toProfile(profileId, 'Only a Guard of ' + boardPlace(hold) + ' posts a bounty. Nothing was taken.');
      return true;
    }
    var fee = isJob ? boardFee(hold, 'job', JOB_FEE) : boardFee(hold, 'notice', NOTICE_FEE);
    var cost = fee + (wanted ? 0 : reward);
    var short = wanted ? 'That costs ' + fee + ' gold to pin; the bounty is settled in play.' : isJob
      ? 'That costs ' + cost + ' gold, ' + fee + ' for the board and the ' + reward +
        ' reward, and you do not have it. Nothing was taken.'
      : 'That costs ' + fee + ' gold and you do not have it.';
    if (!Number.isSafeInteger(cost)) {
      toProfile(profileId, short);
      return true;
    }
    var who = 'somebody';
    try {
      var ap = mp.get(actorId, 'appearance');
      if (ap && ap.name) { who = String(ap.name); }
    } catch (e) { }
    var made = { by: profileId, name: who, title: words.title, text: words.body, at: Date.now(),
                 job: !!isJob, taken: 0 };
    // The reward is held on the ledger in pay, the way a letter's 15 and a
    // haul's pay are (noticeHolds), until the poster says it is done.
    if (isJob) { made.pay = wanted ? 0 : reward; }
    if (wanted) made.bounty = reward;
    /*
      A WANTED POSTER (#4565). Decided 22 Oct: written by a person, nothing
      in the game detects a crime and Skyrim's own bounty stays out of it.
      Its reward is put up front and held like any job's, and paid out only
      when a guard of this hold confirms it was earned (jobDone). Only the
      hold's guards and its Jarl take one down (unpin).
    */
    if (wanted) { made.wanted = true; made.alive = !!exactWords.alive; made.name = boardPlace(hold) + ' Guard'; }
    if (business) { made.name = business.name; }
    // On the board only once the pack's take is saved (#4901): landPost.
    var r = packs.begin(actorId, goldCut(cost, short),
      'post', { hold: hold, made: made, cost: cost, fee: fee, reward: reward, deletedFee:boardFeeDeleted(hold,isJob?'job':'notice',fee) });
    toProfile(profileId, r.why || r.line ||
      ('Your ' + (wanted ? 'wanted poster' : (isJob ? 'job' : 'notice')) + ' goes on the board in ' + hold +
       ' once your pack is saved, in a moment.'));
    if (r.line) { refreshPanel(actorId); }
    return true;
  }

  /* A notice or a job onto its board, once its fee is saved out of the pack (#4901). */
  function landPost(row, landed) {
    var hold = row.data.hold, made = row.data.made, cost = row.data.cost, fee = row.data.fee, reward = row.data.reward;
    var isJob = !!made.job;
    var kind = made.wanted ? 'wanted poster' : (isJob ? 'job' : 'notice');
    if (!landed) {
      return 'Your pack was not saved with the ' + cost + ' gold out of it, so it is still yours and the ' +
             kind + ' is not on the board.';
    }
    made.at = Date.now();
    if (!notices[hold]) { notices[hold] = []; }
    notices[hold].push(made);
    funds[hold] = (Number(funds[hold]) || 0) + settledBoardCost(row,fee);
    plog(made.name, '(profile ' + made.by + ') posted a ' + kind + ' in', hold, 'for', cost, 'gold:', made.title);
    if (made.wanted) {
      return 'Your wanted poster is on the board in ' + hold + '. That cost ' + cost + ' gold for the board. Settle its written bounty in play.';
    }
    return isJob
      ? 'Your job is on the board in ' + hold + '. That cost ' + cost + ' gold: ' + fee +
        ' for the board, and the ' + reward + ' reward, held until you say the job is done. ' +
        'Then it goes to whoever took it.'
      : 'Your notice is on the board in ' + hold + '. That cost ' + fee + ' gold.';
  }

  /*
    A NOTICE IN AN OFFICE'S NAME (#513). The world stage block's proclaim is
    the only caller, and nothing calls that in play yet.

    An office's notice is the office's word, not somebody's purchase: no fee
    is taken, nothing goes onto any hold's ledger and nothing is held there,
    so funds and heldOn are as they were. It is otherwise a notice like a
    person's, on the wall, with the same 60 and 600
    limits. It is put up by nobody: by is 0, which is no profile, so no
    person sees it as their own and only that hold's Guard or Jarl takes it
    down, the same as any post on their board (#502, #2551). name is the
    office, which is what the wall shows, and office marks it as one.

    Every hold named has to have a board, and the words have to fit, or the
    whole call is refused and nothing is written. 'all' is every hold that
    has a board. A hold named twice gets one notice. signer { pid, name } is
    who wrote it, shown on the court's own page and not on the board.
  */
  function officePost(holdList, office, title, body, days, signer) {
    var named = holdList === 'all'
      ? LEDGER_HOLDS.filter(function (h) { return Object.prototype.hasOwnProperty.call(boards, h); })
      : (typeof holdList === 'string' ? [holdList] : holdList);
    if (!Array.isArray(named) || !named.length) { return { ok: false, why: 'Name a hold. Nothing was put up.' }; }
    var keys = [];
    for (var i = 0; i < named.length; i++) {
      var k = String(named[i] || '').trim().toLowerCase();
      if (LEDGER_HOLDS.indexOf(k) < 0 || !Object.prototype.hasOwnProperty.call(boards, k)) {
        return { ok: false, why: 'No board in ' + String(named[i]) + '. Nothing was put up.' };
      }
      if (keys.indexOf(k) < 0) { keys.push(k); }
    }
    var who = String(office || '').replace(/\s+/g, ' ').trim();
    if (!who) { return { ok: false, why: 'Name the office it is from. Nothing was put up.' }; }
    if (who.length > POST_TITLE_CHARS) {
      return { ok: false, why: 'An office is up to ' + POST_TITLE_CHARS + ' characters. Nothing was put up.' };
    }
    var head = String(title || '').replace(/\s+/g, ' ').trim();
    if (!head) { return { ok: false, why: 'Give the notice a title. Nothing was put up.' }; }
    if (head.length > POST_TITLE_CHARS) {
      return { ok: false, why: 'A title is up to ' + POST_TITLE_CHARS + ' characters. That one is ' +
               head.length + '. Nothing was put up.' };
    }
    var text = String(body || '').trim();
    if (!text) { return { ok: false, why: 'Say what the notice says. Nothing was put up.' }; }
    if (text.length > POST_BODY_CHARS) {
      return { ok: false, why: 'What the notice says is up to ' + POST_BODY_CHARS + ' characters. That is ' +
               text.length + '. Nothing was put up.' };
    }
    var at = Date.now();
    for (var j = 0; j < keys.length; j++) {
      if (!notices[keys[j]]) { notices[keys[j]] = []; }
      var post = { by: 0, office: true, name: who, title: head, text: text, at: at, expiresAt: days ? at + days * 86400000 : 0,
                   job: false, taken: 0 };
      if (signer) { post.signed = { pid: signer.pid, name: signer.name }; }
      notices[keys[j]].push(post);
    }
    save();
    plog(who, 'put a notice up in', keys.join(', '), 'with no fee:', head);
    return { ok: true, holds: keys, office: who, title: head };
  }

  function board(parts, actorId, profileId, toProfile, cmd) {
    var arg = (parts && parts.length > 1) ? String(parts[1]).trim().toLowerCase() : '';
    var standing = boardHere(actorId);

    if (arg === 'fees') {
      // Every fee of a hold's board, in BOARD_FEE_KINDS' order: from the board's own page, or Notice board under Office in the Esc menu.
      var feeHold = String(parts[2] || '').toLowerCase(), amounts = String(parts[3] || '').split(',');
      if (!Object.prototype.hasOwnProperty.call(boards, feeHold) || !isStewardOf(profileId, feeHold) || amounts.length !== BOARD_FEE_KINDS.length ||
          !amounts.every(function (word) { return /^\d{1,7}$/.test(word) && Number(word) <= 1000000; })) {
        toProfile(profileId, 'A Steward sets whole fees, up to 1,000,000 gold, for their own hold\'s board.'); return true;
      }
      if (!boardFees[feeHold]) boardFees[feeHold] = {};
      var oldFees = Object.assign({}, boardFees[feeHold]);
      BOARD_FEE_KINDS.forEach(function (type, i) { boardFees[feeHold][type] = Number(amounts[i]); });
      if (!save(true)) { boardFees[feeHold] = oldFees; toProfile(profileId, 'Could not save the fees.'); return true; }
      refreshPanel(actorId); return true;
    }
    if (arg === 'letter' || arg === 'forget') { return letterCmd(arg, String(parts[2] || ''), actorId, profileId, toProfile); }
    if (arg === 'reopen') { return reopenBounty(standing, parts, actorId, profileId, toProfile); }
    // /board here moves it, and only a steward may.
    if (arg === 'here') {
      if (!standing) {
        toProfile(profileId, 'Stand at the board you are moving.');
        return true;
      }
      return moveBoard(standing, actorId, profileId, toProfile);
    }
    /*
      MOVING NEEDS THE WORD 'move', AND READING IS THE DEFAULT.

      This used to move a hold's board whenever a STEWARD named that hold. So a
      steward standing in Riften who said '/board whiterun' to see what was on
      Whiterun's board picked it up and put it down in Riften, was told only
      "whiterun's board is here now", and it was saved. There was no
      confirmation, no way back but walking to the right spot, and no way for a
      steward to read another hold's board at all. The destructive reading of
      the word was the default one, and only for the people trusted with it.

      Found by the audit of 21 September. Placing a board is rare and reading
      one is constant, so the rare thing is the one that has to be spelled out.
    */
    if (arg === 'move') {
      var which = (parts && parts.length > 2)
        ? String(parts[2]).trim().toLowerCase() : standing;
      if (!which) {
        toProfile(profileId, 'Move a board on Notice board, under Office in the Esc menu, standing where you want it.');
        return true;
      }
      return moveBoard(which, actorId, profileId, toProfile, Number(parts[3]) || 0, parts.slice(4).join(' '), cmd);
    }

    // A board is read standing at it, on its panel (boardPanel). Only staff read one from
    // anywhere, on Notice boards under Staff (staffWall).
    toProfile(profileId, 'Stand at a notice board and click it to read it.');
    return true;
  }

  /*
    ------------------------------------------------------ the taker's list

    Patrick: thirty gold for a job, "which goes on the taker's list". So a job
    is the one thing on a board that has a second half: somebody takes it, and
    from then on it is theirs.

    WHAT THE SERVER DOES AND DOES NOT DO. It records who took what and when,
    and it takes the job off the open board so two people do not both go and
    do it. It does not judge whether a job was done: a server that did would
    be a server refereeing roleplay, which is the one thing Patrick has been
    clear it should not do. Since #2554 a job carries a reward, held on the
    ledger from the moment it is posted, and the poster says it is done with
    Say it is done (jobDone, below), the way the poster of a haul confirms
    it. Then the reward goes to the taker.

    A taker can hand it back with /drop, because somebody who takes a job and
    then cannot do it should not leave it dead on the board for ever.
  */
  function take(parts, actorId, profileId, toProfile) {
    var hold = boardHere(actorId);
    if (!hold) {
      toProfile(profileId, 'Stand at a board to take a job off it.');
      return true;
    }
    var list = notices[hold] || [];
    var at = Number((parts && parts[1]) || 0) - 1;
    if (!(at >= 0 && at < list.length)) {
      toProfile(profileId, 'That one is not on the board.');
      return true;
    }
    var n = list[at];
    if (n.down) {
      toProfile(profileId, 'That one has been taken down.');
      return true;
    }
    if (!n.job) {
      toProfile(profileId, 'That is a notice, not a job. There is nothing to take.');
      return true;
    }
    if (n.haul && !(typeof g.__thornswoodIsCompany === 'function' && g.__thornswoodIsCompany(profileId))) {
      toProfile(profileId, 'Only the Free Skyrim Trading Company takes hauls.');
      return true;
    }
    if (n.taken) {
      toProfile(profileId, 'That one has already been taken.');
      return true;
    }
    if (n.by === profileId) {
      toProfile(profileId, 'That is your own job.');
      return true;
    }
    var wait=n.questWait&&Number(n.questWait[profileId])||0;
    if(wait>Date.now()){toProfile(profileId,'You can take it again in '+Math.ceil((wait-Date.now())/1000)+' seconds.');return true;}
    var who = 'somebody';
    try {
      var ap = mp.get(actorId, 'appearance');
      if (ap && ap.name) { who = String(ap.name); }
    } catch (e) { }
    n.taken = profileId;
    n.takenName = who;
    n.takenAt = Date.now();
    save();
    if (n.letter) {
      plog(who, 'took a letter for', n.to, 'in', hold);
      toProfile(profileId, 'You take the letter for ' + n.to + ', from ' + n.name + '. It is sealed. ' +
                'Find ' + n.to + ', look at them within about 10 metres, and hand it over with the key ' +
                'the prompt shows. The ' + (Number(n.pay) || 0) + ' gold is yours.');
      refreshPanel(actorId);
      return true;
    }
    if (n.haul) {
      var tenth = haulTenth(n.pay, n) || 0;
      plog(who, 'took a haul in', hold, 'to', n.dest + ':', n.text);
      toProfile(profileId, 'You take the haul to ' + n.dest + ': ' + n.text + '. At ' + n.dest + '\'s board, ' +
                n.name + ' or a steward confirms it on the board, and ' +
                (n.pay - tenth) + ' gold is yours. The company keeps ' + tenth + '.');
      refreshPanel(actorId);
      return true;
    }
    plog(who, 'took a job in', hold + ':', n.title);
    if (n.wanted && n.bounty != null) {
      toProfile(profileId, 'You take it: ' + n.title + '. Settle the written bounty in play.');
      refreshPanel(actorId);
      return true;
    }
    toProfile(profileId, 'You take it: ' + n.title + '. Go and see ' + n.name + ' about it. The ' +
              (Math.floor(Number(n.pay)) || 0) + ' gold reward is held until ' + n.name + ' says it is done.');
    refreshPanel(actorId);
    return true;
  }

  /*
    A JOB DONE, AND ITS REWARD PAID (#2554).

        /job done 4      Say it is done, on the poster's own taken job, at its board

    NOBODY TYPES THIS. The board panel's Say it is done sends it, on a job
    of yours that somebody has taken, at the board it is on. Patrick, 15
    Oct: the reward "is held for whoever does the job, as today's job pay
    is", which is a haul's pay, and a haul is confirmed by the person who
    posted it. So the poster says when it is done, and nobody else: the
    server does not judge it. The taker is handed the whole reward out of the
    ledger it was held on (handHaul), or, while they are away, it is held as
    owed to them and haulTick hands it over when they are back. The job comes
    down the way a take down does, keeping its number. The fee stays with
    the hold.
  */
  function jobDone(parts, actorId, profileId, toProfile) {
    var hold = boardHere(actorId);
    if (!hold) {
      toProfile(profileId, 'Stand at the board you put the job on.');
      return true;
    }
    var list = notices[hold] || [];
    var at = Number((parts && parts[2]) || 0) - 1;
    if (!(Number.isInteger(at) && at >= 0 && at < list.length)) {
      toProfile(profileId, 'That one is not on the board.');
      return true;
    }
    var n = list[at];
    if (n.down) {
      toProfile(profileId, 'That one has been taken down.');
      return true;
    }
    if (!n.job || n.letter || n.haul) {
      toProfile(profileId, 'That is not a job with a reward.');
      return true;
    }
    /*
      A WANTED POSTER'S BOUNTY (#4565). Decided 22 Oct: the reward is held
      "until a guard confirms". So a guard of this hold confirms it, at this
      board, and nobody else does, the poster included. A guard who took the
      poster themselves cannot confirm their own bounty. The pay out is the
      same as a job's: handHaul, out of the ledger it was held on, owed to
      the taker and paid into their pack once it is saved.
    */
    var wanted = !!n.wanted;
    if (wanted && !(isGuard(profileId, hold) || (n.bounty != null && (isStewardOf(profileId, hold) || isStaffHere(profileId))))) {
      toProfile(profileId, 'Only a guard of ' + hold + ' confirms a wanted poster\'s bounty was earned.');
      return true;
    }
    if (wanted && n.taken && Number(n.taken) === Number(profileId)) {
      toProfile(profileId, 'You took that bounty yourself. Another guard of ' + hold + ' confirms it.');
      return true;
    }
    // Its poster never confirms it (decided 22 Oct), a guard who put it up included.
    if (wanted && Number(n.by) === Number(profileId)) {
      toProfile(profileId, 'You put that poster up yourself. Another guard of ' + hold + ' confirms it.');
      return true;
    }
    if (!wanted && Number(n.by) !== Number(profileId)) {
      toProfile(profileId, 'Only the person who posted a job says it is done.');
      return true;
    }
    if (!n.taken) {
      toProfile(profileId, 'Nobody has taken that job yet.');
      return true;
    }
    if (wanted && n.bounty != null) {
      n.done = Date.now();
      n.doneBy = profileId;
      takedown(hold, at, profileId);
      toProfile(profileId, 'Bounty settled in play. The paper was taken down.');
      refreshPanel(actorId);
      return true;
    }
    var reward = Math.floor(Number(n.pay)) || 0;
    var taker = n.takenName || 'Whoever took it';
    var r = handHaul(hold, n, Number(n.taken), reward,
                     (wanted ? 'wanted poster ' + (at + 1) + ' confirmed by a guard, the bounty to '
                             : 'job ' + (at + 1) + ' done, the reward to ') + taker, wanted ? 'bounty' : 'reward');
    if (r.why) {
      plog('the reward of job', at + 1, 'in', hold, 'could not be paid:', r.why);
      toProfile(profileId, 'That did not work: ' + r.why + ' Nothing was paid.');
      return true;
    }
    n.paid = reward;
    n.done = Date.now();
    n.doneBy = profileId;
    takedown(hold, at, profileId);
    if (wanted) {
      plog('law: a guard of', hold, '(' + personName(actorId) + ', profile ' + profileId + ') confirmed',
           (n.name || 'somebody') + '\'s wanted poster', at + 1, 'earned by', taker + ':', n.title,
           r.owed ? '(owed while away)' : '(paid)');
      toProfile(profileId, 'Confirmed: ' + n.title + '. ' + taker +
                (r.owed ? ' is away, so the ' + reward + ' gold bounty is held for them until they are next in the world.'
                        : ' is paid the ' + reward + ' gold bounty.'));
      if (!r.owed) {
        toProfile(n.taken, 'A guard of ' + hold + ' confirms you earned the bounty: ' + n.title + '. The ' + reward +
                  ' gold is in your pack.');
      }
      if (onlineActorOf(Number(n.by))) {
        toProfile(n.by, 'A guard of ' + hold + ' confirmed your wanted poster was earned: ' + n.title + '. ' +
                  taker + ' has the ' + reward + ' gold.');
      }
      refreshPanel(actorId);
      if (r.to) { refreshPanel(r.to); }
      return true;
    }
    if (r.owed) {
      plog(taker, 'is owed', reward, 'for job', at + 1, 'in', hold + ':', n.title);
      toProfile(profileId, 'Done: ' + n.title + '. ' + taker + ' is away, so the ' + reward +
                ' gold reward is held for them until they are next in the world.');
    } else {
      plog(taker, 'was paid', reward, 'for job', at + 1, 'in', hold + ':', n.title);
      toProfile(profileId, 'Done: ' + n.title + '. ' + taker + ' is paid the ' + reward + ' gold reward.');
      toProfile(n.taken, n.name + ' says your job is done: ' + n.title + '. The ' + reward +
                ' gold reward is in your pack.');
    }
    refreshPanel(actorId);
    if (r.to) { refreshPanel(r.to); }
    return true;
  }

  /*
    What somebody is carrying off the boards, anywhere in Skyrim: My jobs on
    the board panel, and Quests in the Esc menu (#1627). It was /jobs, typed.
    The panel has Hand it back on the rows of the board you stand at, and
    Quests has it on every row (/myquests board-leave).
  */
  function jobsOf(profileId, includeWaiting) {
    var out = [];
    for (var hold in notices) {
      if (!Object.prototype.hasOwnProperty.call(notices, hold)) { continue; }
      var list = notices[hold];
      for (var i = 0; i < list.length; i++) {
        var n = list[i];
        var active=n.job&&Number(n.taken)===Number(profileId)&&!n.down;
        var waitUntil=includeWaiting&&n.job&&!n.down&&n.questWait&&Number(n.questWait[profileId])||0;
        if (active || waitUntil>Date.now()) {
          // A job's title, reward and body (#2554); a letter and a haul keep their one line.
          var plain = !n.letter && !n.haul;
          out.push({ hold: hold, where: (boards[hold] && boards[hold].where) || hold, n: i + 1, at: n.at,
                     name: n.name || 'somebody',
                     title: plain ? String(n.title || '') : '',
                     reward: plain ? (Math.floor(Number(n.pay)) || 0) : 0,
                     text: n.letter ? sealed(n) : (n.haul ? haulText(n) : (n.text || '')),
                     letter: !!n.letter, haul: !!n.haul, parcel: !!n.parcel, wanted: !!(n.wanted && plain),
                     position:boards[hold]&&boards[hold].pos,cell:boards[hold]&&boards[hold].cell,
                     map:g.__thornswoodMapLocation&&boards[hold]?g.__thornswoodMapLocation(boards[hold].cell,boards[hold].pos):null,
                     active:active,waitUntil:active?0:waitUntil });
        }
      }
    }
    return out;
  }

  /*
    PUT A TAKEN BOUNTY BACK UP. A bounty is settled in play (Patrick, 18 Dec),
    so when whoever took it did not bring anybody in, the people who may call
    it settled may also say it is open again: /board reopen <hold> <number>
    <when it was pinned>, which the Taken bounties page sends.
  */
  function reopenBounty(hold, parts, actorId, profileId, toProfile) {
    var n = hold && hold === String(parts[2] || '') ? (notices[hold] || [])[Number(parts[3]) - 1] : null;
    if (!n || n.down || !n.wanted || !n.taken || String(n.at) !== String(parts[4] || '')) {
      toProfile(profileId, 'That bounty is not one that is taken on this board.'); refreshPanel(actorId); return true;
    }
    if (!(isGuard(profileId, hold) || isStewardOf(profileId, hold) || isStaffHere(profileId))) {
      toProfile(profileId, 'A guard or the Steward of this hold puts a bounty back up.'); return true;
    }
    var had = { taken: n.taken, takenName: n.takenName };
    n.taken = 0; n.takenName = null;
    if (save() === false) { Object.assign(n, had); toProfile(profileId, 'Could not save that. The bounty is still taken.'); return true; }
    plog('law:', personName(actorId), 'put a bounty in', hold, 'back up:', n.title, 'that', had.takenName, 'had');
    if (Number(had.taken) !== Number(profileId) && onlineActorOf(Number(had.taken))) {
      toProfile(had.taken, 'The bounty you took in ' + boardPlace(hold) + ' is back on the board: ' + n.title + '.');
    }
    refreshPanel(actorId);
    return true;
  }

  /* The board work this person was paid for in the last thirty days, for the Quests page. */
  function finishedOf(profileId) {
    var KEPT_MS = 30 * 86400000, out = [];
    for (var hold in notices) {
      if (!Object.prototype.hasOwnProperty.call(notices, hold)) { continue; }
      notices[hold].forEach(function (n) {
        var at = Number(n.done || n.delivered) || 0;
        if (!n.job || Number(n.taken) !== Number(profileId) || !(at > Date.now() - KEPT_MS)) { return; }
        out.push({ source: 'Board', kind: n.wanted ? 'Bounty' : (n.haul ? 'Haul' : (n.parcel ? 'Parcel' : (n.letter ? 'Letter' : 'Job'))),
                   title: n.letter ? sealed(n) : (n.haul ? haulText(n) : String(n.title || n.text || '')),
                   from: n.name || 'somebody', paid: Number(n.paid) || 0, at: at, keptTo: at + KEPT_MS });
      });
    }
    return out;
  }

  /*
    Hand one back, so it does not sit dead on the board. From the board panel
    it is the one on the board you stand at; from Quests in the Esc menu it is
    named by its board and when it went up, from anywhere.
  */
  function dropJob(parts, actorId, profileId, toProfile) {
    var named = String((parts && parts[2]) || '');
    var hold = named ? (Object.prototype.hasOwnProperty.call(notices, named) ? named : '') : boardHere(actorId);
    if (!hold) {
      toProfile(profileId, 'Stand at the board you took it from.');
      return true;
    }
    var list = notices[hold] || [];
    var at = Number((parts && parts[1]) || 0) - 1;
    if (!(at >= 0 && at < list.length)) {
      toProfile(profileId, 'That one is not on the board.');
      return true;
    }
    var n = list[at];
    if (!n.job || n.taken !== profileId || n.down || (named && Number(parts[3]) !== Number(n.at))) {
      toProfile(profileId, 'That is not one of yours.');
      return true;
    }
    if (n.parcel && parcelBusy(hold, at, n)) {
      toProfile(profileId, 'That parcel is on its way into somebody\'s pack. Wait a moment.');
      return true;
    }
    /*
      A HAUL DROPPED IS A HAUL ENDED, #1393. docs/systems/trading-company.md:
      on a drop the pay returns to the poster's pack and the ledger goes down
      by that pay, and the fee stays. A haul with its pay gone cannot sit on
      the board for somebody else, so it comes down.
    */
    if (n.haul) { return cancelHaul(hold, at, n, 'drop', actorId, profileId, toProfile); }
    var quests=g.__thornswoodQuests;
    var seconds=quests&&quests.leaveSeconds?quests.leaveSeconds():0;
    var previous={taken:n.taken,takenName:n.takenName,questWait:n.questWait};
    n.taken=0;
    n.takenName=null;
    if(seconds>0){
      var waits={},now=Date.now();
      Object.keys(n.questWait||{}).forEach(function(pid){if(n.questWait[pid]>now)waits[pid]=n.questWait[pid];});
      waits[profileId]=now+seconds*1000;n.questWait=waits;
    }
    if(save()===false){Object.assign(n,previous);toProfile(profileId,'Could not safely put that job back.');return true;}
    plog(profileId, 'gave a job back in', hold);
    refreshPanel(actorId);
    return true;
  }

  /*
    ------------------------------------------------------- taking one down

        /unpin 3      take down notice 3 on the board you are standing at

    Until this, nothing took a notice down: a notice paid for was up for ever,
    and so was a job its poster no longer needed doing. A poster can take down
    their own notice or their own untaken job, and nobody else's.

    A JOB SOMEBODY HAS TAKEN STAYS UP. It is on the taker's list, and pulling
    it out from under them would take it off their Your jobs with no word to
    either of them. It can come down once they hand it back.

    NO REFUND. The fee went onto the hold's ledger the moment the notice was
    posted, and the ledger is the hold's money.

    THE NUMBERS DO NOT MOVE. The panel's Take, Put it back and Take down send
    a notice's place in the list, drawn on the wall a moment before. Cutting a
    notice out would shift every newer one down by one, so somebody who
    pressed Take on 4 would take the job that had been 5. So a notice that
    comes down stays in the list marked down, and the wall and take step over
    it.

    takedown is the store half, with no rule in it about who may. It is on
    g.__thornswoodProperty so the guards (entries 209 and 208) can tear
    notices down on their own rule when they exist; until then the only
    caller is a poster's own /unpin.
  */
  function takedown(hold, at, byWhom) {
    var list = notices[hold] || [];
    var n = list[at];
    if (!n || n.down) { return null; }
    n.down = Date.now();
    n.downBy = byWhom;
    save();
    return n;
  }

  function unpin(parts, actorId, profileId, toProfile, expected) {
    var hold = boardHere(actorId);
    if (!hold) {
      toProfile(profileId, 'Stand at the board you put it on.');
      return true;
    }
    // Resolve the board once. New page intents bind this captured board and
    // its original creation before any authority, refund or haul operation.
    if (expected && (!Object.prototype.hasOwnProperty.call(boards, expected.hold) || expected.hold !== hold)) {
      toProfile(profileId, 'The board changed. Review the current board and press again.');
      refreshPanel(actorId);
      return true;
    }
    var list = notices[hold] || [];
    var at = Number((parts && parts[1]) || 0) - 1;
    if (!(at >= 0 && at < list.length)) {
      toProfile(profileId, 'That one is not on the board.');
      return true;
    }
    var n = list[at];
    if (expected && (!n || !Number.isSafeInteger(n.at) || n.at < 0 || n.at !== expected.at)) {
      toProfile(profileId, 'That post changed. Review the current board and press again.');
      refreshPanel(actorId);
      return true;
    }
    if (n.down) {
      toProfile(profileId, 'That one is already down.');
      return true;
    }
    if (n.parcel && parcelBusy(hold, at, n)) {
      toProfile(profileId, 'That parcel is on its way into somebody\'s pack. Wait a moment.');
      return true;
    }
    /*
      A WANTED POSTER COMES DOWN BY THE LAW (#4565). Decided 22 Oct: the
      hold's Jarl and guards take one down, and nobody else, the person who
      put it up included. Its held reward goes back to whoever put it up,
      held for them while they are away (guardTakedown). The fee stays.
    */
    if (n.wanted) {
      if (isGuard(profileId, hold) || isStewardOf(profileId, hold) || isStaffHere(profileId)) {
        return guardTakedown(hold, at, n, actorId, profileId, toProfile);
      }
      toProfile(profileId, 'Only a guard of ' + hold + ' or its ' + seatTitle(hold) + ' takes a wanted poster down.');
      return true;
    }
    /*
      A STEWARD CANCELS A HAUL, #1393, open or taken, at the board it was
      posted on. The pay goes back to the poster and the fee stays, the same
      as the poster's own /unpin before anybody has taken it.
    */
    // The court's own paper comes down by the court, the Steward or staff. A
    // Guard takes down everybody else's (Patrick, 18 Dec, as drawn).
    if (n.office) {
      if (isCourtOf(profileId, hold) || isStewardOf(profileId, hold) || isStaffHere(profileId)) {
        return guardTakedown(hold, at, n, actorId, profileId, toProfile);
      }
      toProfile(profileId, 'Only the court of ' + hold + ', its Steward or staff takes a proclamation down.');
      return true;
    }
    // A steward of this board's hold (#2551).
    var stewardHaul = !!n.haul && isStewardOf(profileId, hold);
    // That hold's Guard or Jarl takes down any post on its board (#502,
    // #2551), and on no other hold's.
    if (n.by !== profileId && !stewardHaul && (isGuard(profileId, hold) || isStewardOf(profileId, hold) || isStaffHere(profileId))) {
      return guardTakedown(hold, at, n, actorId, profileId, toProfile);
    }
    if (n.by !== profileId && !stewardHaul) {
      toProfile(profileId, 'That is not yours to take down.');
      return true;
    }
    if (n.job && n.taken && !stewardHaul) {
      toProfile(profileId, 'That job is taken. It can come down once they hand it back.');
      return true;
    }
    if (n.haul) {
      return cancelHaul(hold, at, n, Number(n.by) === Number(profileId) ? 'own' : 'steward',
                        actorId, profileId, toProfile);
    }
    /*
      A LETTER'S PAY COMES BACK, #1374, and so does a job's reward, #2554.
      The board fee stays, like any notice's. The courier's 15 and the
      reward were only held, and with nobody to carry the letter or do the
      job they are the poster's again. Paid before it comes down, so a pack
      that cannot be written leaves it up and the gold still held. A job
      somebody has taken was refused above, so its taker never loses it.
    */
    var back = n.job ? payHeld(hold, n, actorId) : 0;
    if (back < 0) {
      toProfile(profileId, 'That did not work. The ' + (n.letter ? 'letter' : 'job') + ' is still up.');
      return true;
    }
    // A parcel's stack goes into this hold's drop box for its sender, in takedown's save (#4560).
    var boxed = n.parcel ? parcelToBox(hold, n) : 0;
    takedown(hold, at, profileId);
    if (n.letter) {
      var what = n.parcel ? 'parcel' : 'letter';
      plog(n.name, 'took down a', what, 'for', n.to, 'in', hold, 'and had', back, 'back');
      toProfile(profileId, 'You take the ' + what + ' down. The ' + back + ' gold for the courier comes back ' +
                'to you. ' + (boxed ? 'What was in it is in this hold\'s drop box for you. ' : '') +
                'The fee is not refunded.');
      refreshPanel(actorId);
      return true;
    }
    plog(n.name, 'took down', n.job ? 'a job' : 'a notice', 'in', hold + ':', n.title,
         n.job ? 'and had the ' + back + ' reward back' : '');
    toProfile(profileId, 'You take it down. ' + (n.job ? 'The ' + back + ' gold reward comes back to you. ' : '') +
              'The fee is not refunded.');
    refreshPanel(actorId);
    return true;
  }

  /*
    A GUARD TAKES A POST DOWN (#502). Patrick, 11 October: guards have "the
    ability to remove posts from a notice board ... only within their own
    hold". And 15 October (#2551): taking down a post needs that hold's Guard
    or Jarl. unpin sends a guard or the Jarl of the board's hold here for any
    post on it that is not their own; a guard or Jarl of another hold, at
    this board, is anybody. The fee stays with the hold, as it does when a poster takes
    their own down. Gold the post holds goes back to its poster, the way a
    steward's take down of a haul sends the pay back: a haul through
    cancelHaul, a letter's 15 through handHaul, held for them while they are
    away. Whoever had taken it is told it is off their list.
  */
  function guardTakedown(hold, at, n, actorId, profileId, toProfile) {
    var how = isGuard(profileId, hold) ? 'guard' : isJarlOf(profileId, hold) ? 'jarl' : isStewardOf(profileId, hold) ? 'steward' : isCourtOf(profileId, hold) ? 'court' : 'staff';
    var byWhom = { guard: 'a guard', jarl: 'the ' + seatTitle(hold), steward: 'a Steward', court: 'the court', staff: 'staff' }[how];
    if (n.haul) {
      return cancelHaul(hold, at, n, how, actorId, profileId, toProfile);
    }
    var back = 0, owed = false;
    // A letter's 15, or a job's reward (#2554): what the post holds goes back to its poster.
    if (n.job) {
      var pay = Math.floor(Number(n.pay)) || 0;
      if (pay > 0) {
        var r = handHaul(hold, n, Number(n.by), pay,
                         (n.letter ? 'a letter for ' + (n.to || 'somebody')
                                   : (n.wanted ? 'wanted poster ' : 'job ') + (at + 1)) +
                         ' taken down by ' + byWhom + ', the pay back to ' + (n.name || 'its poster'),
                         n.letter ? (n.parcel ? 'parcel' : 'letter') : (n.wanted ? 'wanted' : 'job'));
        if (r.why) {
          toProfile(profileId, 'That did not work: ' + r.why + ' The ' +
                    (n.letter ? 'letter' : (n.wanted ? 'wanted poster' : 'job')) + ' is still up.');
          return true;
        }
        back = pay;
        owed = r.owed;
      }
    }
    var boxed = n.parcel ? parcelToBox(hold, n) : 0;
    takedown(hold, at, profileId);
    var kind = n.parcel ? 'parcel' : n.letter ? 'letter' : (n.wanted ? 'wanted poster' : (n.job ? 'job' : 'notice'));
    var fee = (boxed ? 'What was in it is in this hold\'s drop box for its sender. ' : '') + 'The fee is not refunded.';
    var held = n.letter ? 'gold for the courier' : 'gold reward';
    // A letter's words are sealed, and the log does not record them either.
    plog('law:', byWhom, 'of', hold, '(' + personName(actorId) + ', profile ' + profileId + ') took down',
         (n.name || 'somebody') + '\'s', kind, at + 1, 'in',
         hold + (n.letter ? '' : ': ' + (n.title || '') + ': ' + (n.text || '')));
    toProfile(profileId, 'You take ' + (n.name || 'somebody') + '\'s ' + kind + ' down.' +
              (back ? ' The ' + back + ' ' + held + ' goes back to them' +
                      (owed ? ' when they are next in the world' : '') + '.' : '') + ' ' + fee);
    if (onlineActorOf(Number(n.by))) {
      toProfile(n.by, byWhom.charAt(0).toUpperCase() + byWhom.slice(1) + ' took your ' + kind + ' in ' + hold + ' down.' +
                (back && !owed ? ' The ' + back + ' ' + held + ' is back in your pack.' : '') + ' ' + fee);
    }
    if (n.taken && Number(n.taken) !== Number(profileId) && onlineActorOf(Number(n.taken))) {
      toProfile(n.taken, 'The ' + kind + ' in ' + hold + ' you took was taken down by ' + byWhom + '. It is off your list.');
    }
    refreshPanel(actorId);
    return true;
  }

  /*
    ------------------------------------------------------------- a letter

    NOBODY TYPES THIS (#1595). Patrick, 4 Oct: nothing people do is a chat
    command. Write a letter on the board panel sends the private submission
    (submitBoard) with the profile id of the character it is for, picked
    from the sender's friends (letterAddressee, #4834), and the words.

    #1374, as docs/systems/noticeboards.md has it. A letter is a job with a
    named person at the other end, written standing at the board. The words
    are up to 300 characters, the same cap as /ooc; a longer one is refused
    before any gold is taken rather than cut, because the sender paid for the
    whole letter.

    THE WORDS ARE SEALED. Only deliver hands them to anybody. The wall, the
    panels, Your jobs and the taking line say who it is for and from whom, and
    the log does not record them either.
  */
  // The character a letter or a parcel is for: a profile id, as the panel's pick sends it (#4834).
  function letterToPid(to) {
    if (typeof to !== 'string' || !/^[1-9][0-9]{0,15}$/.test(to)) { return 0; }
    var pid = Number(to);
    return Number.isSafeInteger(pid) ? pid : 0;
  }

  function validLetterWords(words) {
    if (typeof words !== 'string' || !words.trim() || words.length > LETTER_CHARS) return false;
    // JSON can carry an escaped lone surrogate. Keep the words on that text boundary.
    try { encodeURIComponent(words); return true; }
    catch (e) { return false; }
  }

  var BOARD_OWNER_CHANGED = 'Your character changed before this post was handled. Nothing was posted or taken; keep your draft.';
  function boardOwnerMatches(actorId, profileId, expected) {
    if (!Array.isArray(expected) || expected.length !== 3 || !Number.isSafeInteger(expected[0]) ||
        expected[0] < 1 || expected[0] !== profileId || typeof expected[1] !== 'string' || !expected[1] ||
        typeof expected[2] !== 'string' || !/^[1-9][0-9]{0,19}$/.test(expected[2])) return false;
    try {
      return mp.get(actorId, 'profileId') === profileId && mp.getDescFromId(actorId) === expected[1] &&
        mp.getActorRuntimeIdentity(actorId) === expected[2] && mp.get(actorId, 'profileId') === profileId &&
        mp.getDescFromId(actorId) === expected[1] && mp.getActorRuntimeIdentity(actorId) === expected[2];
    } catch (e) { return false; }
  }
  function boardSubmissionCut(actorId, profileId, submission, cut) {
    // Runs inside the existing native admission, immediately before any
    // debit intent. Its captured runtime/life proof still guards the CAS.
    return function (entries) {
      return boardOwnerMatches(actorId, profileId, submission.expectedOwner) ? cut(entries) : BOARD_OWNER_CHANGED;
    };
  }

  // One private UI boundary. The request ID correlates a saved posting only;
  // it is not authorization or an exactly-once/retry key. Legacy routes stay.
  function submitBoard(payload, actorId, profileId, toProfile) {
    var kind = payload && payload[0];
    if (!Array.isArray(payload) || (kind !== 'letter' && kind !== 'haul' && kind !== 'parcel') ||
        payload.length !== (kind === 'letter' ? 6 : kind === 'parcel' ? 9 : 8) ||
        typeof payload[1] !== 'string' || !/^[0-9a-f]{32}$/.test(payload[1]) ||
        typeof payload[2] !== 'string' || LEDGER_HOLDS.indexOf(payload[2]) < 0 ||
        payload.slice(4).some(function (field) { return typeof field !== 'string'; }) ||
        ((kind === 'letter' || kind === 'parcel') && (!letterToPid(payload[4]) || !validLetterWords(payload[5])))) {
      toProfile(profileId, 'That board submission is invalid. Nothing was posted or taken.'); return true;
    }
    if (!boardOwnerMatches(actorId, profileId, payload[3])) { toProfile(profileId, BOARD_OWNER_CHANGED); return true; }
    var desc;
    try {
      desc = mp.getDescFromId(actorId);
      if (mp.get(actorId, 'profileId') !== profileId || typeof desc !== 'string' || !desc) throw new Error('posting owner changed');
    } catch (e) {
      plog('could not identify the owner of a board submission:', e);
      toProfile(profileId, 'That posting owner could not be checked. Nothing was posted or taken.'); return true;
    }
    var meta = { version: 1, id: payload[1], kind: kind, actorDesc: desc };
    var expectedOwner = payload[3].slice();
    if (kind === 'letter') return postLetter(actorId, profileId, toProfile,
      { to: letterToPid(payload[4]), words: payload[5], hold: payload[2], submission: meta, expectedOwner: expectedOwner });
    if (kind === 'parcel') return postParcel(actorId, profileId, toProfile,
      { to: letterToPid(payload[4]), words: payload[5], pay: payload[6], mark: payload[7], count: payload[8],
        hold: payload[2], submission: meta, expectedOwner: expectedOwner });
    // Match the old /haul word boundary, including its whitespace joining.
    var parts = ['/haul', payload[4], payload[5]].concat(payload[6].trim().split(/\s+/));
    return postHaul(parts, actorId, profileId, toProfile, { hold: payload[2], submission: meta, expectedOwner: expectedOwner, business: payload[7] });
  }

  function postLetter(actorId, profileId, toProfile, written) {
    if (!boardOwnerMatches(actorId, profileId, written.expectedOwner)) { toProfile(profileId, BOARD_OWNER_CHANGED); return true; }
    var hold = boardHere(actorId);
    if (!boardOwnerMatches(actorId, profileId, written.expectedOwner)) { toProfile(profileId, BOARD_OWNER_CHANGED); return true; }
    if (!hold) {
      toProfile(profileId, 'Stand at a hold\'s notice board to write a letter there.');
      return true;
    }
    if (written.hold !== hold) {
      toProfile(profileId, 'You are at a different notice board. Nothing was posted or taken.'); return true;
    }
    var addressee = letterAddressee(actorId, written.to);
    if (!addressee) {
      toProfile(profileId, 'Pick who the letter is for from your friends. Nothing was posted or taken.');
      return true;
    }
    var to = addressee.name, words = written.words;
    if (!words || !words.trim()) {
      toProfile(profileId, 'Say what the letter says.');
      return true;
    }
    if (words.length > LETTER_CHARS) {
      toProfile(profileId, 'A letter is up to ' + LETTER_CHARS + ' characters. That one is ' +
                words.length + '. Nothing was taken.');
      return true;
    }
    var fee=boardFee(hold,'letter',LETTER_FEE);
    var cost = fee + LETTER_PAY;
    var who = 'somebody';
    try {
      var ap = mp.get(actorId, 'appearance');
      if (ap && ap.name) { who = String(ap.name); }
    } catch (e) { }
    var made = { by: profileId, name: who, text: words, at: Date.now(),
                 job: true, letter: true, to: to, toPid: addressee.pid, pay: LETTER_PAY, taken: 0 };
    if (written.submission) made.boardSubmission = written.submission;
    // On the board only once the pack's take is saved (#4901): landLetter.
    var postingCut = boardSubmissionCut(actorId, profileId, written,
                                        goldCut(cost, 'A letter costs ' + cost + ' gold and you do not have it.'));
    var r = packs.begin(actorId, postingCut,
                        'letter', { hold: hold, made: made, cost: cost, deletedFee:boardFeeDeleted(hold,'letter',fee) });
    toProfile(profileId, r.why || r.line ||
      ('Your letter for ' + to + ' goes on the board in ' + hold + ' once your pack is saved, in a moment.'));
    if (r.line) { refreshPanel(actorId); }
    return true;
  }

  /* A letter onto its board, once its cost is saved out of the pack (#4901). The words stay out of the log. */
  function landLetter(row, landed) {
    var hold = row.data.hold, made = row.data.made, cost = row.data.cost;
    if (!landed) {
      return 'Your pack was not saved with the ' + cost + ' gold out of it, so it is still yours and the letter for ' +
             made.to + ' is not on the board.';
    }
    made.at = Date.now();
    if (!notices[hold]) { notices[hold] = []; }
    notices[hold].push(made);
    funds[hold] = (Number(funds[hold]) || 0) + settledBoardCost(row,cost-LETTER_PAY);
    plog(made.name, 'posted a letter for', made.to, 'in', hold, 'for', cost, 'gold');
    return 'Your letter for ' + made.to + ' is on the board in ' + hold + '. That cost ' + cost +
           ' gold: ' + (cost - LETTER_PAY) + ' for the board, and ' + LETTER_PAY +
           ' held for whoever carries it.';
  }

  /*
    ------------------------------------------------------------- a parcel

    #4560. A parcel is a letter with one real stack in it. Patrick, 12 Nov:
    it costs the board's LETTER_FEE and a courier pay the sender names, at
    least PARCEL_PAY_MIN, held like a haul's pay. The board panel's Send a
    parcel sends it through the private submission (submitBoard), with the
    stack the sender picked from their pack: its slot, its base and how many.

    ONE STACK, IN EXACTLY ONE PLACE. The gold and the stack leave the pack in
    one write with a receipt (packFirst, #4901), and the parcel goes on the
    board only once that pack is saved (landParcel), the stack held on its
    notice on the hold's ledger the way its pay is. The courier takes it like
    a letter and hands it over face to face, with the same key: the stack goes
    into the recipient's pack through the same kind of write, and the parcel
    comes off the board only once that pack is saved (landParcelHand). A
    server that stops between the pack's write and the register's comes back
    with the stack in the pack or on the board, never both and never neither.

    Taken down before it is carried, by its sender or by a guard or the Jarl,
    the pay goes back as a letter's does and the stack goes into this hold's
    drop box under the sender's own name (parcelToBox), so they take it back
    there as anything they put in.
  */
  function postParcel(actorId, profileId, toProfile, written) {
    if (!boardOwnerMatches(actorId, profileId, written.expectedOwner)) { toProfile(profileId, BOARD_OWNER_CHANGED); return true; }
    var hold = boardHere(actorId);
    if (!boardOwnerMatches(actorId, profileId, written.expectedOwner)) { toProfile(profileId, BOARD_OWNER_CHANGED); return true; }
    if (!hold) {
      toProfile(profileId, 'Stand at a hold\'s notice board to send a parcel from there.');
      return true;
    }
    if (written.hold !== hold) {
      toProfile(profileId, 'You are at a different notice board. Nothing was posted or taken.'); return true;
    }
    var addressee = letterAddressee(actorId, written.to);
    if (!addressee) {
      toProfile(profileId, 'Pick who the parcel is for from your friends. Nothing was posted or taken.');
      return true;
    }
    var pay = /^\d+$/.test(written.pay) ? Number(written.pay) : 0;
    if (!Number.isSafeInteger(pay) || pay < PARCEL_PAY_MIN) {
      toProfile(profileId, 'A parcel\'s courier pay is a whole number of gold, ' + PARCEL_PAY_MIN +
                ' or more. Nothing was taken.');
      return true;
    }
    var count = /^\d+$/.test(written.count) ? Number(written.count) : 0;
    if (!written.mark || !Number.isSafeInteger(count) || count < 1) {
      toProfile(profileId, 'Pick what goes in the parcel from your pack. Nothing was taken.');
      return true;
    }
    var fee=boardFee(hold,'parcel',LETTER_FEE);
    var cost = fee + pay;
    var short = 'A parcel costs ' + cost + ' gold, ' + fee + ' for the board and the ' + pay +
                ' courier pay, and you do not have it. Nothing was taken.';
    if (!Number.isSafeInteger(cost)) {
      toProfile(profileId, short);
      return true;
    }
    var made = { by: profileId, name: characterName(actorId), text: written.words, at: Date.now(),
                 job: true, letter: true, parcel: true, to: addressee.name, toPid: addressee.pid, pay: pay, taken: 0 };
    if (written.submission) made.boardSubmission = written.submission;
    var payFor = goldCut(cost, short);
    // On the board only once the pack's take is saved (#4901): landParcel.
    var r = packs.begin(actorId, boardSubmissionCut(actorId, profileId, written, function (entries) {
      var slot = stackAt(entries, written.mark, count);
      if (slot < 0) { return 'Your pack changed. Nothing was taken.'; }
      var it = entries[slot];
      var kept = JSON.parse(JSON.stringify(it));
      delete kept.worn; delete kept.wornLeft;
      kept.count = count;
      it.count = (Number(it.count) || 0) - count;
      if (it.count <= 0) { entries.splice(slot, 1); }
      var paid = payFor(entries);
      if (typeof paid === 'string') { return paid; }
      return { entries: paid.entries, taken: [paid.taken[0], kept] };
    }), 'parcel', { hold: hold, made: made, cost: cost, pay: pay, deletedFee:boardFeeDeleted(hold,'parcel',fee) });
    toProfile(profileId, r.why || r.line ||
      ('Your parcel for ' + addressee.name + ' goes on the board in ' + hold + ' once your pack is saved, in a moment.'));
    if (r.line) { refreshPanel(actorId); }
    return true;
  }

  /* A parcel onto its board, once its gold and its stack are saved out of the pack (#4560). */
  function landParcel(row, landed) {
    var hold = row.data.hold, made = row.data.made, cost = row.data.cost, pay = row.data.pay;
    var kept = JSON.parse(JSON.stringify(row.taken[1] || {}));
    var count = Number(kept.count) || 0;
    delete kept.count;
    var what = itemName(kept);
    if (!landed) {
      return 'Your pack was not saved with the ' + cost + ' gold and ' + what + ' out of it, so they are still ' +
             'yours and the parcel for ' + made.to + ' is not on the board.';
    }
    made.at = Date.now();
    made.parcel = { entry: kept, count: count, what: what };
    if (!notices[hold]) { notices[hold] = []; }
    notices[hold].push(made);
    funds[hold] = (Number(funds[hold]) || 0) + settledBoardCost(row,cost-pay);
    plog(made.name, 'posted a parcel for', made.to, 'in', hold, 'for', cost, 'gold, holding', count, what);
    return 'Your parcel for ' + made.to + ' is on the board in ' + hold + ', with ' +
           (count > 1 ? count + ' ' : '') + what + ' in it. That cost ' + cost + ' gold: ' + (cost - pay) +
           ' for the board, and ' + pay + ' held for whoever carries it.';
  }

  /* Whether this parcel is on its way into somebody's pack right now: a hand over waiting on that pack's save. */
  function parcelBusy(hold, at, n) {
    for (var i = 0; i < debits.length; i++) {
      var d = debits[i];
      if (d && d.kind === 'parcel-hand' && d.data && d.data.hold === hold && d.data.at === at &&
          Number(d.data.stamp) === Number(n && n.at)) { return true; }
    }
    return false;
  }

  /*
    A parcel taken down before it is carried: its stack into this hold's drop
    box, under its sender's own name, as if they had left it there (#4560).
    The caller's save writes it with the take down.
  */
  function parcelToBox(hold, n) {
    var p = n && n.parcel;
    if (!p || typeof p !== 'object' || !p.entry || p.boxed) { return 0; }
    var d = dropboxOf(hold);
    var by = Number(n.by) || 0;
    var name = n.name || 'somebody';
    var item = { n: d.next++, by: by, name: name, kind: 'left', baseId: p.entry.baseId,
                 count: Number(p.count) || 0, what: p.what || itemName(p.entry),
                 entry: JSON.parse(JSON.stringify(p.entry)), forName: name, forPid: by, at: Date.now() };
    d.items.push(item);
    boxLog(hold, { act: 'in', n: item.n, who: by, whoName: name, by: by, byName: name,
                   what: item.what, count: item.count, forName: name, forPid: item.forPid, note: 'a parcel taken down off the board' });
    p.boxed = item.n;
    return item.n;
  }

  /*
    THE HAND OVER (#4560). deliver has checked the courier, the reach and the
    name. The first parcel they carry for this person that is not already on
    its way goes into that person's pack through packFirst, with nothing taken
    out: the stack is the one its notice holds, which landParcel took off the
    sender's pack. Answers the courier's line.
  */
  function handParcel(parcels, actorId, profileId, toProfile, them, theirName, theirPid, courier, seen) {
    var c = null;
    for (var i = 0; i < parcels.length && !c; i++) {
      if (!parcelBusy(parcels[i].hold, parcels[i].at, parcels[i].n)) { c = parcels[i]; }
    }
    if (!c) { return 'The parcel is already on its way into ' + theirName + '\'s pack.'; }
    var p = c.n.parcel;
    if (!p || typeof p !== 'object' || !p.entry || !(Number(p.count) > 0)) {
      plog('a parcel in', c.hold, (c.at + 1), 'holds nothing to hand over');
      return 'That parcel holds nothing the server can hand over. Tell staff with /helpme.';
    }
    var give = recoverPropertyItem(Object.assign({}, p.entry, { count: Number(p.count) }));
    if (!give) { return 'The parcel holds something unavailable. You still have it.'; }
    var r = packs.begin(them, function (entries) {
      entries.push(give);
      return { entries: entries, taken: [] };
    }, 'parcel-hand', { hold: c.hold, at: c.at, stamp: c.n.at, courier: profileId, courierName: courier,
                       courierIs: seen.first, courierBy: seen.mid, toPid: theirPid, toName: theirName });
    if (r.why) {
      plog('a parcel from', c.n.name, 'could not go into', theirName + '\'s pack:', r.why);
      return 'The parcel could not go into ' + theirName + '\'s pack just now. You still have it.';
    }
    if (r.line) { toProfile(theirPid, r.line); }
    return 'You hand ' + theirName + ' the parcel from ' + c.n.name + '. Your ' + (Math.floor(Number(c.n.pay)) || 0) +
           ' gold comes once it is in their pack' + (r.line ? '.' : ', in a moment.') +
           (parcels.length > 1 ? ' You carry more for them: hand over again.' : '');
  }

  /*
    A parcel into its recipient's pack, once that pack is saved with it
    (#4560). Landed, the parcel comes off the board as delivered in the same
    register write, and its pay is owed to the courier, who haulTick pays out
    of the ledger it was held on. Not landed, nothing changed: the stack is
    still on the board, and the courier still has the parcel. Answers the line
    for the recipient.
  */
  function landParcelHand(row, landed) {
    var d = row.data;
    var n = (notices[d.hold] || [])[d.at];
    var right = !!n && !!n.parcel && typeof n.parcel === 'object' && Number(n.at) === Number(d.stamp);
    if (!landed) {
      return 'The parcel ' + (right ? 'from ' + n.name + ' ' : '') + 'did not go into your pack. ' +
             d.courierIs + ' still has it.';
    }
    if (!right || n.delivered) {
      plog('a parcel went into', d.toName + '\'s pack and its notice is not on', d.hold + '\'s board as it was:', d.at + 1);
      return 'A parcel is in your pack.';
    }
    var pay = Math.floor(Number(n.pay)) || 0;
    var count = Number(n.parcel.count) || 0;
    var what = n.parcel.what || itemName(n.parcel.entry);
    n.delivered = Date.now();
    n.deliveredTo = d.toPid;
    n.down = n.delivered;
    n.downBy = d.courier;
    n.pay = 0;
    n.paid = pay;
    if (pay > 0) {
      n.owed = pay;
      n.owedTo = d.courier;
      n.owedFor = 'carried';
    }
    plog(d.courierName, 'handed', d.toName, 'a parcel from', n.name, 'off the board in', d.hold + ':', count, what);
    return 'A parcel from ' + n.name + ', handed to you by ' + d.courierBy + '. ' +
           (count > 1 ? count + ' ' : '') + what + ' is in your pack.' + (n.text ? ' With it:\n' + n.text : '');
  }

  /*
        /deliver ff000103    the form id the crosshair gives, as /trade takes

    NOBODY TYPES THIS (#1595). The look prompt shows Hand over the letter
    while you carry one for the person under the crosshair (lettersCarried,
    below, through the near list's `d`), and its key sends this line with
    their form id. A name still finds them, the way findPerson always has,
    but nothing a person reads names /deliver.

    Every letter the courier carries for that person goes over at once,
    within the trade reach. Who they are is what is checked and nothing
    else: the character the sender picked (toPid, #4834), by profile id, so
    somebody else with the same name is refused like anybody else, with the
    letter still in the courier's hands, and the courier is paid nothing for
    it. The server does not judge what a letter says. The person it is for
    is told the words, who wrote them and who brought them. The courier is
    paid each letter's held 15 out of the ledger it was counted on, and the
    letter comes off the wall the way a take down does, keeping its number.
  */
  function deliver(parts, actorId, profileId, toProfile) {
    var carried = [];
    for (var h in notices) {
      if (!Object.prototype.hasOwnProperty.call(notices, h)) { continue; }
      var list = notices[h] || [];
      for (var i = 0; i < list.length; i++) {
        var n = list[i];
        if (n && n.letter && !n.down && Number(n.taken) === Number(profileId)) {
          carried.push({ hold: h, at: i, n: n });
        }
      }
    }
    if (!carried.length) {
      toProfile(profileId, 'You are not carrying a letter. Take one off a board first.');
      return true;
    }
    var want = (parts && parts.length > 1) ? parts.slice(1).join(' ').trim() : '';
    if (!want) {
      toProfile(profileId, 'Look at the person the letter is for, and use the key the prompt shows.');
      return true;
    }
    var soc = g.__thornswoodSocial;
    if (!soc || !soc.findPerson || !soc.nameOfPerson || !soc.profileOf || !soc.nameInLine) {
      toProfile(profileId, 'That is not running on this server.');
      return true;
    }
    var found = soc.findPerson(want);
    if (!found || !found.actorId) {
      toProfile(profileId, (found && found.why) || 'Nobody here by that name.');
      return true;
    }
    var them = found.actorId;
    if (them === actorId) { toProfile(profileId, 'That is you.'); return true; }
    if (!letterReach(actorId, them)) {
      toProfile(profileId, 'Stand closer. A letter is handed over within about 10 metres.');
      return true;
    }
    var theirName = soc.nameOfPerson(them);
    var theirPid = Number(soc.profileOf(them)) || 0;
    if (!theirPid) {
      // Nobody to hand the words to, so nothing is paid and nothing comes down.
      toProfile(profileId, 'The server cannot tell who that is right now. Try again in a moment.');
      return true;
    }
    var mine = [];
    var fors = [];
    for (var k = 0; k < carried.length; k++) {
      var forPid = Number(carried[k].n.toPid) || 0;
      if (forPid && forPid === theirPid) { mine.push(carried[k]); }
      else if (fors.indexOf(carried[k].n.to || 'somebody') === -1) { fors.push(carried[k].n.to || 'somebody'); }
    }
    if (!mine.length) {
      // Their name only if the courier knows it (#7476): a refusal is not a way to learn a stranger's.
      var seen = soc.nameInLine(actorId, them, true);
      toProfile(profileId, seen + ' is not who it is for. What you carry is for ' +
                fors.join(', ') + '. Nothing was handed over.');
      return true;
    }
    var courier = soc.nameOfPerson(actorId);
    // What the one handed it reads the courier as: their name only if they know it (#7476).
    var courierSeen = { first: soc.nameInLine(them, actorId, true), mid: soc.nameInLine(them, actorId, false) };
    var paid = 0;
    var handed = 0;
    var parcels = [];
    for (var m = 0; m < mine.length; m++) {
      var c = mine[m];
      // A parcel goes into their pack, saved before it comes down (#4560): handParcel.
      if (c.n.parcel) { parcels.push(c); continue; }
      var got = payHeld(c.hold, c.n, actorId);
      if (got < 0) {
        toProfile(profileId, 'That did not work. You still have the letter for ' + c.n.to + '.');
        continue;
      }
      paid += got;
      c.n.delivered = Date.now();
      c.n.deliveredTo = theirPid;
      takedown(c.hold, c.at, profileId);
      handed++;
      plog(courier, 'handed', theirName, 'a letter from', c.n.name, 'off the board in', c.hold,
           'and was paid', got);
      toProfile(theirPid, 'A letter from ' + c.n.name + ', handed to you by ' + courierSeen.mid + ':\n' + c.n.text);
    }
    if (handed) {
      toProfile(profileId, 'You hand ' + theirName + (handed === 1 ? ' the letter. ' : ' ' + handed +
                ' letters. ') + paid + ' gold is yours.');
    }
    if (parcels.length) {
      toProfile(profileId, handParcel(parcels, actorId, profileId, toProfile, them, theirName, theirPid, courier, courierSeen));
    }
    if (handed || parcels.length) {
      refreshPanel(actorId);
      refreshPanel(them);
    }
    return true;
  }

  /* Within the trade's reach of each other, in the same cell. */
  function letterReach(a, b) {
    var reach = LETTER_REACH;
    try {
      var tr = g.__thornswoodTrade;
      if (tr && tr.TRADE && Number(tr.TRADE.reach) > 0) { reach = Number(tr.TRADE.reach); }
    } catch (e) { }
    try {
      var ca = String(mp.get(a, 'worldOrCellDesc') || '');
      var cb = String(mp.get(b, 'worldOrCellDesc') || '');
      if (!ca || ca !== cb) { return false; }
      var pa = mp.get(a, 'pos'), pb = mp.get(b, 'pos');
      if (!pa || !pb) { return false; }
      var dx = pa[0] - pb[0], dy = pa[1] - pb[1], dz = pa[2] - pb[2];
      return (dx * dx + dy * dy + dz * dz) <= reach * reach;
    } catch (e2) { return false; }
  }

  /*
    WHO CARRIES A LETTER FOR WHOM, for the look prompt (#1595). The prompt
    shows Hand over the letter only while you carry a letter for the person
    under the crosshair, and only the server knows what anybody carries, so
    the social block's near list marks that person with `d`. deliver checks
    everything again when the line arrives: this decides what is drawn, never
    what is paid.

    One pass over every board, so the near list asks once a tick rather than
    once for every two people standing together. carries matches the
    character the way deliver does, by the profile id the sender picked
    (#4834).
  */
  function lettersCarried() {
    var byCourier = {};
    for (var h in notices) {
      if (!Object.prototype.hasOwnProperty.call(notices, h)) { continue; }
      var list = notices[h] || [];
      for (var i = 0; i < list.length; i++) {
        var n = list[i];
        if (!n || !n.letter || n.down || !n.taken || !(Number(n.toPid) > 0)) { continue; }
        var who = String(Number(n.taken));
        (byCourier[who] = byCourier[who] || []).push(Number(n.toPid));
      }
    }
    return {
      carries: function (courierPid, theirPid) {
        var key = String(Number(courierPid));
        var tos = Object.prototype.hasOwnProperty.call(byCourier, key) ? byCourier[key] : null;
        return !!tos && Number(theirPid) > 0 && tos.indexOf(Number(theirPid)) !== -1;
      }
    };
  }

  /*
    ------------------------------------------------------------- a haul

    NOBODY TYPES THESE. Patrick, 4 Oct: no chat commands for anything people
    do, only buttons and GUI. The board panel (game/ui/thornswood-board.js)
    sends them, the way it sends /job and /take:

        /haul 80 riften a crate of iron ingots    Ask for a haul, at the board it leaves from
        /haul done whiterun 4                     Confirm, at the board it went to

    so /haul is in WORDS and kept out of PLAYER_WORDS, and nothing a person
    reads names it.

    #1393, as docs/systems/trading-company.md has it. A haul is a job on a
    board with a pay and a destination hold. Posting it takes the job fee,
    30, and the pay in full, never halved, and both go onto the posting
    hold's ledger. The pay is held there the way a letter's 15 is, until the
    haul is confirmed or taken down.

    take and Your jobs treat it as any job. It comes down before it is delivered
    three ways, and each hands the pay back out of the ledger to the poster
    and keeps the fee (cancelHaul): the hauler's /dropjob, the poster's /unpin
    before anybody has taken it, and a steward's /unpin at the posting board,
    open or taken. Nothing was delivered, so the company keeps no tenth.

    On a confirm, by the poster or a steward, standing at the board the haul
    named, the company keeps its cut of the pay: the cut the haul was posted
    under, from the company's terms (#512, #2695; a tenth, rounded down, and
    nothing under 10 gold as they ship). The haul fee is the company's too,
    and apart from the board's job fee. The hauler is handed the rest out of the ledger, so the
    ledger drops by what the hauler received and keeps the fee and the tenth.
    It is the poster's gold moving, never new gold.

    AN ORDINARY JOB IS NOT A HAUL. A confirm answers only a job posted as a
    haul. An ordinary job's reward (#2554) is paid by its poster's Pay the
    reward, at the board it is on (jobDone), and no company tenth is kept.

    SOMEBODY AWAY IS PAID WHEN THEY ARE BACK. The server hands gold to a pack,
    and a pack is written only while its owner is in the world. When the
    hauler on a confirm, or the poster on a drop or a steward's cancel, is
    away, the haul still comes down, and what is theirs stays held on the
    ledger as owed to them (handHaul). haulTick moves it off the ledger into
    what the register owes them the next time they are in the world, and
    the pack takes it from there (#4258). Nothing else can spend it in the
    meantime.
  */
  var HAUL_EVERY_MS = 5000;

  /*
    The company's cut of a haul's pay (#512, #2695): the cut haul n was
    posted under, read by the company terms block (a tenth, rounded down, and
    nothing under 10 gold, as the terms ship). null when the terms are not
    loaded, and then nothing is paid. The name is the one it had when the cut
    was a fixed tenth.
  */
  function haulTenth(pay, n) {
    var c = g.__thornswoodCompany;
    if (!c || typeof c.haulCut !== 'function') { return null; }
    return c.haulCut({ pay: Math.floor(Number(pay)) || 0, cut: n && n.cut });
  }

  /** A haul's line on the wall and in Your jobs: where it goes and the pay. */
  function haulText(n) {
    return 'haul to ' + n.dest + ' for ' + (Math.floor(Number(n.pay)) || 0) + ' gold: ' + (n.text || '');
  }

  /* What a person is told when the panel's line is short of something. */
  var HAUL_HOW = 'A haul is sent from the notice board: click the board, and fill in Ask for a haul. ' +
                 'It is confirmed on the board of the hold it went to.';

  function haulCmd(parts, actorId, profileId, toProfile) {
    var first = (parts && parts.length > 1) ? String(parts[1]).trim().toLowerCase() : '';
    if (first === 'done') { return confirmHaul(parts, actorId, profileId, toProfile); }
    if (!first) {
      toProfile(profileId, HAUL_HOW);
      return true;
    }
    return postHaul(parts, actorId, profileId, toProfile);
  }

  function postHaul(parts, actorId, profileId, toProfile, submission) {
    if (submission && !boardOwnerMatches(actorId, profileId, submission.expectedOwner)) { toProfile(profileId, BOARD_OWNER_CHANGED); return true; }
    var hold = boardHere(actorId);
    if (submission && !boardOwnerMatches(actorId, profileId, submission.expectedOwner)) { toProfile(profileId, BOARD_OWNER_CHANGED); return true; }
    if (!hold || hold === ROOM_BOARD) {
      toProfile(profileId, 'Stand at the board of the hold you are sending from to post a haul.');
      return true;
    }
    if (submission && submission.hold !== hold) {
      toProfile(profileId, 'You are at a different notice board. Nothing was posted or taken.'); return true;
    }
    var word = String(parts[1] || '').trim();
    var pay = /^\d+$/.test(word) ? Number(word) : 0;
    if (!(pay > 0) || !Number.isSafeInteger(pay)) {
      toProfile(profileId, 'The pay is a whole number of gold, above nothing. ' + HAUL_HOW);
      return true;
    }
    var dest = String(parts[2] || '').trim().toLowerCase();
    if (LEDGER_HOLDS.indexOf(dest) < 0 || !Object.prototype.hasOwnProperty.call(boards, dest)) {
      toProfile(profileId, 'A haul goes to one of the ten towns: ' + LEDGER_HOLDS.join(', ') + '.');
      return true;
    }
    if (dest === hold) {
      toProfile(profileId, 'A haul goes from one hold to another, and this is ' + hold + '\'s board.');
      return true;
    }
    var text = parts.slice(3).join(' ').trim();
    if (!text) {
      toProfile(profileId, 'Say what it carries. ' + HAUL_HOW);
      return true;
    }
    var business = submission && submission.business ? postsFor(profileId, submission.business) : null;
    if (submission && submission.business && !business) {
      toProfile(profileId, 'You cannot post for that business. Nothing was taken.');
      return true;
    }
    // The haul fee and the cut are the company's terms (#512, #2695), apart from the board's job fee.
    var co = g.__thornswoodCompany;
    if (!co || typeof co.haulFee !== 'function' || typeof co.stampHaul !== 'function') {
      toProfile(profileId, 'The company\'s terms are not loaded on this server, so no haul is posted. Tell staff with /helpme.');
      return true;
    }
    var fee = boardFee(hold,'haul',co.haulFee());
    var cost = fee + pay;
    var short = 'That costs ' + cost + ' gold, ' + fee + ' for the board and the ' + pay +
                ' pay, and you do not have it. Nothing was taken.';
    if (!Number.isSafeInteger(cost)) {
      toProfile(profileId, short);
      return true;
    }
    var who = 'somebody';
    try {
      var ap = mp.get(actorId, 'appearance');
      if (ap && ap.name) { who = String(ap.name); }
    } catch (e) { }
    // The haul carries the cut it was posted under, so a change of terms never re-prices it.
    var made = co.stampHaul({ by: profileId, name: business ? business.name : who, text: text, at: Date.now(),
                              job: true, haul: true, dest: dest, pay: pay, taken: 0 });
    if (submission) made.boardSubmission = submission.submission;
    // On the board only once the pack's take is saved (#4901): landHaul.
    var postingCut = goldCut(cost, short);
    if (submission) postingCut = boardSubmissionCut(actorId, profileId, submission, postingCut);
    var r = packs.begin(actorId, postingCut, 'haul',
                        { hold: hold, made: made, cost: cost, fee: fee, pay: pay, dest: dest, deletedFee:boardFeeDeleted(hold,'haul',fee) });
    toProfile(profileId, r.why || r.line ||
      ('Your haul to ' + dest + ' goes on the board in ' + hold + ' once your pack is saved, in a moment.'));
    if (r.line) { refreshPanel(actorId); }
    return true;
  }

  /*
    A haul onto its board, once its cost is saved out of the pack (#4901).
    The coin is counted on the hold's ledger in the same write as the notice
    (the debit's landing), so the two cannot part, and nothing is ever handed
    back: the pack's take is saved before any of it is counted.
  */
  function landHaul(row, landed) {
    var hold = row.data.hold, made = row.data.made, cost = row.data.cost;
    var fee = row.data.fee, pay = row.data.pay, dest = row.data.dest;
    if (!landed) {
      return 'Your pack was not saved with the ' + cost + ' gold out of it, so it is still yours and the haul to ' +
             dest + ' is not on the board.';
    }
    made.at = Date.now();
    if (!notices[hold]) { notices[hold] = []; }
    notices[hold].push(made);
    funds[hold] = (Number(funds[hold]) || 0) + settledBoardCost(row,fee);
    plog(cost, 'gold onto', hold + '\'s ledger:', 'a haul to ' + dest + ': the ' + fee + ' fee, and ' + pay + ' pay held');
    plog(made.name, 'posted a haul in', hold, 'to', dest, 'for', pay, 'gold and the', fee, 'fee');
    return 'Your haul to ' + dest + ' is on the board in ' + hold + ', number ' +
           notices[hold].length + '. That cost ' + cost + ' gold: ' + fee + ' for the board, and the ' +
           pay + ' pay, held until it is confirmed at ' + dest + '.';
  }

  function confirmHaul(parts, actorId, profileId, toProfile) {
    var standing = boardHere(actorId);
    if (!standing) {
      toProfile(profileId, 'Stand at the board of the hold the haul went to.');
      return true;
    }
    var from = String(parts[2] || '').trim().toLowerCase();
    var num = Number(parts[3] || 0);
    if (LEDGER_HOLDS.indexOf(from) < 0 || !Number.isInteger(num) || num < 1) {
      toProfile(profileId, 'That haul is not on any board. ' + HAUL_HOW);
      return true;
    }
    var at = num - 1;
    var n = (notices[from] || [])[at];
    if (!n) {
      toProfile(profileId, 'There is no number ' + num + ' on ' + from + '\'s board.');
      return true;
    }
    if (!n.haul) {
      toProfile(profileId, 'That is not a haul. A job\'s reward is paid by whoever posted it, ' +
                'with Say it is done, under Posted in My jobs at its own board.');
      return true;
    }
    if (n.down) {
      toProfile(profileId, 'That haul is already paid or taken down.');
      return true;
    }
    if (standing !== n.dest) {
      toProfile(profileId, 'That haul goes to ' + n.dest + '. It is confirmed at ' + n.dest + '\'s board.');
      return true;
    }
    // A steward of the hold it came to (#2551): the board it is confirmed at is theirs.
    if (Number(n.by) !== Number(profileId) && !isStewardOf(profileId, n.dest)) {
      toProfile(profileId, 'Only the person who posted it, or a steward of ' +
                ((boards[n.dest] && boards[n.dest].where) || n.dest) +
                ', confirms a haul.');
      return true;
    }
    if (!n.taken) {
      toProfile(profileId, 'Nobody has taken that haul.');
      return true;
    }
    if (Number(n.taken) === Number(profileId)) {
      toProfile(profileId, 'The hauler does not confirm their own haul. The person who posted it, or a steward, does.');
      return true;
    }
    var pay = Math.floor(Number(n.pay)) || 0;
    var tenth = haulTenth(pay, n);
    if (tenth === null) {
      toProfile(profileId, 'The company\'s terms are not loaded on this server, so nothing was paid. Tell staff with /helpme.');
      return true;
    }
    var got = pay - tenth;
    var r = handHaul(from, n, Number(n.taken), got,
                     'haul ' + num + ' to ' + n.dest + ' delivered, ' + tenth + ' kept for the company', 'hauled');
    if (r.why) {
      plog('a haul in', from, 'could not be paid:', r.why);
      toProfile(profileId, 'That did not work: ' + r.why + ' Nothing was paid.');
      return true;
    }
    n.paid = got;
    n.kept = tenth;
    n.done = Date.now();
    n.doneBy = profileId;
    takedown(from, at, profileId);
    // One haul between two holds, for staff's hold economy page (#3164).
    var economy = g.__thornswoodEconomy;
    if (economy && typeof economy.hauled === 'function') {
      try { economy.hauled(from, n.dest); } catch (e) { plog('the hold economy could not count a haul:', e); }
    }
    var hauled = n.takenName || 'The hauler';
    var kept = tenth ? ', and the company keeps ' + tenth + '.' : '. Under 10 gold, the company keeps nothing.';
    if (r.owed) {
      plog(hauled, 'is owed', got, 'for a haul from', from, 'to', n.dest, 'and the company kept', tenth);
      toProfile(profileId, 'The haul from ' + from + ' is in: ' + n.text + '. ' + hauled + ' is away, so the ' + got +
                ' gold is held on ' + from + '\'s ledger for them until they are next in the world' + kept);
    } else {
      plog(hauled, 'was paid', got, 'for a haul from', from, 'to', n.dest, 'and the company kept', tenth);
      toProfile(profileId, 'The haul from ' + from + ' is in: ' + n.text + '. ' + hauled + ' is paid ' + got +
                ' gold out of ' + from + '\'s ledger' + kept);
      toProfile(n.taken, 'Your haul to ' + n.dest + ' is confirmed. ' + got + ' gold is in your pack.' +
                (tenth ? ' The company kept ' + tenth + '.' : ''));
    }
    if (Number(n.by) !== Number(profileId)) {
      toProfile(n.by, 'Your haul to ' + n.dest + ' was confirmed by a steward. ' + hauled + ' ' +
                (r.owed ? 'is owed ' : 'was paid ') + got + '.');
    }
    refreshPanel(actorId);
    if (r.to) { refreshPanel(r.to); }
    return true;
  }

  /*
    A haul's held gold to one person: `amount` of what n holds on `hold`'s
    ledger, to the profile `toPid`. In the world, the same comes off the
    ledger and is owed into their pack in the same register write, and the
    pack takes it from there (#4258). Away, nothing leaves the ledger: n holds
    it as owed to them, and haulTick hands it over when they are next in the
    world. Either way n.pay is 0 after, so the haul is paid once. `owedFor` is
    'hauled' or 'back', for the line they read then.

    Answers { why } with nothing changed when it cannot, otherwise { owed } and
    the actor it was paid to, { to }.
  */
  function handHaul(hold, n, toPid, amount, reason, owedFor) {
    var why = mayWithdraw(hold, amount, n);
    if (why) { return { why: why }; }
    var to = onlineActorOf(toPid);
    if (!to) {
      n.pay = 0;
      n.owed = amount;
      n.owedTo = toPid;
      n.owedFor = owedFor;
      save();
      plog(amount, 'gold held on', hold + '\'s ledger for', toPid, 'until they are in the world:', reason);
      return { owed: true, to: 0 };
    }
    if (!owe(toPid, { baseId: GOLD_ID, count: amount }, '')) { return { why: 'the server cannot tell who they are.' }; }
    withdraw(hold, amount, reason, n);
    n.pay = 0;
    save();
    return { owed: false, to: to };
  }

  /*
    What a haul, a letter or a job (#2554) owes somebody who was away, off
    the ledger it was held on and owed into their pack now they are in the
    world, in one register write; the pack takes it from there (#4258), and
    the line below is what they read when it lands. A ledger that cannot pay
    it is written to the log once a boot, and the gold stays held.
  */
  var haulShort = {};
  function haulTick() {
    var online = [];
    try { online = mp.get(0, 'onlinePlayers') || []; } catch (e) { return; }
    if (!online.length) { return; }
    var here = {};
    for (var i = 0; i < online.length; i++) {
      var pid = profileOf(online[i]);
      if (pid) { here[pid] = online[i]; }
    }
    var walls = notices.testroom && boards.testroom ? LEDGER_HOLDS.concat('testroom') : LEDGER_HOLDS;
    for (var h = 0; h < walls.length; h++) {
      var hold = walls[h];
      var list = notices[hold] || [];
      for (var j = 0; j < list.length; j++) {
        var n = list[j];
        // Letters and hauls are jobs, and so is a job with a reward (#2554).
        var owed = (n && n.job) ? (Math.floor(Number(n.owed)) || 0) : 0;
        if (!(owed > 0) || !here[Number(n.owedTo)]) { continue; }
        var to = here[Number(n.owedTo)];
        var why = mayWithdraw(hold, owed, n);
        if (why) {
          if (!haulShort[hold + ':' + j]) {
            haulShort[hold + ':' + j] = true;
            plog(n.letter ? 'letter' : (n.haul ? 'haul' : 'job'), j + 1, 'in', hold, 'owes', owed,
                 'and cannot pay it:', why);
          }
          continue;
        }
        var line = n.owedFor === 'carried'
          ? 'You handed over the parcel for ' + (n.to || 'somebody') + ' from ' + hold + '. The ' + owed +
            ' gold for carrying it is in your pack.'
          : n.owedFor === 'parcel'
          ? 'While you were away, a guard took your parcel for ' + (n.to || 'somebody') + ' in ' + hold +
            ' down. The ' + owed + ' gold for the courier is back in your pack, and what was in it is in ' + hold +
            '\'s drop box for you. The fee is not refunded.'
          : n.owedFor === 'letter'
          ? 'While you were away, a guard took your letter for ' + (n.to || 'somebody') + ' in ' + hold +
            ' down. The ' + owed + ' gold for the courier is back in your pack. The fee is not refunded.'
          : n.owedFor === 'job'
          ? 'While you were away, a guard took your job in ' + hold + ' down: ' + (n.title || '') + '. The ' +
            owed + ' gold reward is back in your pack. The fee is not refunded.'
          : n.owedFor === 'reward'
          ? 'While you were away, ' + (n.name || 'the person who posted it') + ' said the job you took in ' + hold +
            ' is done: ' + (n.title || '') + '. The ' + owed + ' gold reward is in your pack.'
          // A wanted poster (#4565): its bounty confirmed, or the poster taken down.
          : n.owedFor === 'bounty'
          ? 'While you were away, a guard of ' + hold + ' confirmed you earned the bounty: ' + (n.title || '') +
            '. The ' + owed + ' gold is in your pack.'
          : n.owedFor === 'wanted'
          ? 'While you were away, your wanted poster in ' + hold + ' was taken down: ' + (n.title || '') + '. The ' +
            owed + ' gold reward is back in your pack. The fee is not refunded.'
          : n.owedFor === 'hauled'
          ? 'While you were away, your haul to ' + n.dest + ' was confirmed. ' + owed + ' gold is in your pack.' +
            ((Number(n.kept) || 0) ? ' The company kept ' + n.kept + '.' : '')
          : 'While you were away, your haul to ' + n.dest + ' came down. The ' + owed +
            ' gold pay is back in your pack. The fee is not refunded.';
        if (!owe(Number(n.owedTo), { baseId: GOLD_ID, count: owed }, line)) { continue; }
        withdraw(hold, owed, (n.letter ? 'letter ' + (j + 1) + ' for ' + (n.to || 'somebody')
                              : n.haul ? 'haul ' + (j + 1) + ' to ' + n.dest
                              : 'job ' + (j + 1)) + ', held for somebody who was away', n);
        n.owed = 0;
        save();
        plog('owed', owed, 'gold of a', n.letter ? 'letter' : (n.haul ? 'haul' : 'job'), 'in', hold,
             'to', personName(to));
      }
    }
  }

  if (g.__thornswoodHaulTimer) { try { clearInterval(g.__thornswoodHaulTimer); } catch (e) { } }
  g.__thornswoodHaulTimer = setInterval(
    guard('haulTick', haulTick), HAUL_EVERY_MS);

  /*
    ------------------------------------------------ word to the holder (#2680)

    Patrick, 17 October, decision 6B on #507: a holder is told, in the world,
    when somebody picks their door's lock or presents their deed, so they can
    answer it through RP. Nothing is typed, and it decides nothing: a dispute
    about who should have the place is the court's.

    WHY NOBODY WAS TOLD BEFORE. A locked reference is never announced to this
    server (activationService.ts in the fork), so that Skyrim's own
    lockpicking runs, and until #9062 the server never heard a lock open. A
    presented deed was kept quiet on purpose (the deed in claim()), because
    a notice at the moment turns a theft into an alarm.

    SO THE WORD IS LATE, AND IT COMES FROM SOMEBODY IN THE WORLD. A runner
    from the steward's office of the building's hold, or a neighbour where no
    hold covers it, finds the holder delayMinutes after the act, or the next
    time they are in the world after that. They learn what happened, where,
    roughly when and, with describe on, what the person looked like: race and
    sex, never a name, a profile or an account. A name is for RP to bring out.
    The log keeps who, for staff and the court, the way every other property
    act is logged.

    THE PICK IS THE SERVER'S OWN: the engine opens a lock only for somebody
    at it with its key or a lockpick, and says so through mp.onLockOpened
    (#9062). A pick counts here (picked, below) at a way in of a held
    building, by somebody with no way through it. The limits below hold the
    word down. They are staff data, game/data/property-word.json; anything
    missing or wrong there is WORD_DEFAULTS, and the log says so.

    THE BOOK is the register's word key (wordBook, read beside the claims), so
    a restart keeps a word that has not gone out and a wipe moves it aside
    with the claims. A word that has gone out stays only as long as the limits
    need to count it.
  */
  var WORD_DEFAULTS = {
    pick: { on: true, delayMinutes: 20, describe: true, samePickerMinutes: 360 },
    deed: { on: true, delayMinutes: 10, describe: true },
    bundle: true, perHolderPerDay: 6, maxPending: 20, keepDays: 14,
    everySeconds: 30
  };

  /* What the log says a report came to. */
  var WORD_SAID = {
    'new': 'word goes to the holder',
    bundled: 'added to the word that has not reached them yet',
    same: 'already counted for that person at that door',
    day: 'the holder has had as much word of picks today as the limit allows',
    full: 'as much word as the limit allows is already waiting for the holder',
    off: 'word of this is turned off',
    nobody: 'there is nobody to tell'
  };

  /* The ten playable races, as a neighbour would put it. */
  var WORD_RACE = {
    nord: 'Nord', imperial: 'Imperial', breton: 'Breton', redguard: 'Redguard',
    highelf: 'High Elf', woodelf: 'Wood Elf', darkelf: 'Dark Elf', orc: 'Orc',
    argonian: 'Argonian', khajiit: 'Khajiit'
  };

  /*
    The limits, read once at start out of game/data/property-word.json and
    checked key by key: a number has to be a number at or above its floor and
    a switch has to be true or false, or that key stays the default.
  */
  var wordRulesRead = null;
  function wordRules() {
    if (wordRulesRead) { return wordRulesRead; }
    var out = JSON.parse(JSON.stringify(WORD_DEFAULTS));
    var doc = null;
    try {
      var fs = require('fs');
      var path = require('path');
      var root = typeof __dirname === 'string' ? __dirname : path.dirname(__filename);
      // #2873: on a server the file is not beside this one; STAFF_DATA carries it.
      doc = typeof STAFF_DATA !== 'undefined' && STAFF_DATA['property-word.json']
        ? JSON.parse(JSON.stringify(STAFF_DATA['property-word.json']))
        : JSON.parse(fs.readFileSync(path.join(root, 'data', 'property-word.json'), 'utf8').replace(/^\uFEFF/, ''));
    } catch (e) {
      plog('word: game/data/property-word.json would not read, so the limits are the defaults:',
           e && e.message ? e.message : e);
      doc = null;
    }
    var bad = [];
    function has(o, k) { return !!o && Object.prototype.hasOwnProperty.call(o, k); }
    function num(src, key, dst, floor, where) {
      if (!has(src, key)) { return; }
      if (typeof src[key] !== 'number' || !isFinite(src[key]) || src[key] < floor) { bad.push(where + key); return; }
      dst[key] = src[key];
    }
    function flag(src, key, dst, where) {
      if (!has(src, key)) { return; }
      if (typeof src[key] !== 'boolean') { bad.push(where + key); return; }
      dst[key] = src[key];
    }
    if (doc && typeof doc === 'object') {
      ['pick', 'deed'].forEach(function (k) {
        if (!has(doc, k)) { return; }
        var s = doc[k];
        if (!s || typeof s !== 'object') { bad.push(k); return; }
        flag(s, 'on', out[k], k + '.');
        flag(s, 'describe', out[k], k + '.');
        num(s, 'delayMinutes', out[k], 0, k + '.');
        if (k === 'pick') { num(s, 'samePickerMinutes', out[k], 0, k + '.'); }
      });
      flag(doc, 'bundle', out, '');
      num(doc, 'perHolderPerDay', out, 0, '');
      num(doc, 'maxPending', out, 1, '');
      num(doc, 'keepDays', out, 1, '');
      num(doc, 'everySeconds', out, 5, '');
      if (bad.length) {
        plog('word: property-word.json has', bad.join(', '), 'wrong, so those keep the defaults');
      }
    }
    wordRulesRead = out;
    return out;
  }

  /*
    What a neighbour saw: "a Nord man", "an Orc woman". The race is the
    character's own, read the way the recipes read it (raceOf), and anything
    that is not one of the ten playable races is no description at all
    rather than a guess.
  */
  function lookOf(actorId) {
    var race = '';
    try { race = (typeof raceOf === 'function') ? String(raceOf(actorId) || '') : ''; } catch (e) { race = ''; }
    race = race.toLowerCase().replace(/vampire$/, '').replace(/race$/, '');
    var word = Object.prototype.hasOwnProperty.call(WORD_RACE, race) ? WORD_RACE[race] : '';
    if (!word) { return ''; }
    var female = false;
    try {
      var ap = mp.get(actorId, 'appearance');
      female = !!(ap && ap.isFemale);
    } catch (e2) { female = false; }
    return (/^[AEIOU]/.test(word) ? 'an ' : 'a ') + word + (female ? ' woman' : ' man');
  }

  /*
    One act, written down for the holder. Answers which of WORD_SAID it came
    to. A pick by the same person at the same building inside
    samePickerMinutes is one pick. With bundle on, a second act at a building
    whose word has not gone out yet is added to that word rather than sent as
    another. Picks are held to perHolderPerDay (0 is no limit) and maxPending;
    a deed is never held back, because it is one word for one transfer.
  */
  function recordWord(kind, building, holder, actorId, by, now) {
    var R = wordRules();
    var K = R[kind];
    if (!K || !K.on) { return 'off'; }
    holder = Number(holder) || 0;
    by = Number(by) || 0;
    if (!(holder > 0)) { return 'nobody'; }
    var list = wordBook.list;
    var look = K.describe ? lookOf(actorId) : '';
    var i, w;
    if (kind === 'pick' && R.pick.samePickerMinutes > 0 && by > 0) {
      for (i = 0; i < list.length; i++) {
        w = list[i];
        if (w.kind === 'pick' && w.building === building && w.holder === holder &&
            w.by.indexOf(by) !== -1 && now - w.last < R.pick.samePickerMinutes * 60000) {
          return 'same';
        }
      }
    }
    if (R.bundle) {
      for (i = 0; i < list.length; i++) {
        w = list[i];
        if (!w.sent && w.kind === kind && w.building === building && w.holder === holder) {
          w.count = Math.min(99, w.count + 1);
          w.last = now;
          if (by > 0 && w.by.indexOf(by) === -1 && w.by.length < 10) { w.by.push(by); }
          if (look && w.looks.indexOf(look) === -1 && w.looks.length < 3) { w.looks.push(look); }
          save();
          return 'bundled';
        }
      }
    }
    if (kind === 'pick') {
      var pending = 0, today = 0;
      for (i = 0; i < list.length; i++) {
        w = list[i];
        if (w.holder !== holder) { continue; }
        if (!w.sent) { pending++; }
        if (w.kind === 'pick' && now - w.at < 86400000) { today++; }
      }
      if (R.perHolderPerDay > 0 && today >= R.perHolderPerDay) { return 'day'; }
      if (pending >= R.maxPending) { return 'full'; }
    }
    list.push({ kind: kind, building: building, holder: holder, by: by > 0 ? [by] : [],
                at: now, last: now, count: 1, due: now + K.delayMinutes * 60000,
                looks: look ? [look] : [], sent: 0 });
    save();
    return 'new';
  }

  /*
    A LOCK OPENED (#9062). The engine's onLockOpened (fork LockOpenedEvent)
    says the server opened a lock, for everybody: (the door or container,
    who opened it, 'key', 'lockpick' or 'spell'). It reports and cannot
    refuse: the lock is open already, and a lock is refused in the engine,
    which opens it only for somebody at it with its key, a lockpick, or a
    spell whose perk opens it (#9672: Odin's Ondusi's Opening and Unhinging).
  */
  mp.onLockOpened = guard('onLockOpened', function (refrId, actorId, how) {
    picked(refrId, actorId, how);
    if (g.__thornswoodOffice) { g.__thornswoodOffice.lockOpened(refrId, how); }
    return true;
  });

  /*
    A pick of a building's lock, for word to its holder (#2680): a lockpick,
    or a spell that opens a lock (Patrick, 20 December 2026, B on
    q-odin-locks: the server counts the spell as a pick, so the holder gets
    word), at a way in of a held building, not a cell, by somebody with no
    way through it. Answers which of WORD_SAID it came to, or why it did not
    count.
  */
  function picked(refrId, actorId, how) {
    if (String(how) !== 'lockpick' && String(how) !== 'spell') { return 'not a pick'; }
    var now = Date.now();
    var R = wordRules();
    var profileId = 0;
    try { profileId = Number(mp.get(actorId, 'profileId')) || 0; } catch (e) { profileId = 0; }
    var who = personName(actorId);
    function no(why) {
      plog('word: a pick by', who, '(profile ' + profileId + ') did not count:', why);
      return why;
    }
    if (!R.pick.on) { return 'off'; }
    var desc = '';
    try { desc = String(mp.getDescFromId(Number(refrId) >>> 0) || ''); } catch (e) { desc = ''; }
    var building = desc ? buildingOf(desc) : null;
    if (!building) { return 'not a door of a building'; }
    if (wayOut(desc)) { return no('that door is a way out of ' + nameOf(building)); }
    if (jailHoldOf(desc)) { return no('that is a cell door'); }
    var held = holderOf(building);
    if (!held) { return no(nameOf(building) + ' is held by nobody'); }
    if (mayPass(actorId, profileId, building)) { return no('they may turn ' + nameOf(building) + '\'s lock anyway'); }
    var r = recordWord('pick', building, held.by, actorId, profileId, now);
    plog('word:', who, '(profile ' + profileId + ') picked the lock of', nameOf(building), 'held by',
         held.name, '(profile ' + held.by + '):', WORD_SAID[r] || r);
    return r;
  }

  /* Roughly when, the way somebody passing it on would say it. */
  function wordWhen(ms) {
    var m = Math.max(0, Math.round(ms / 60000));
    if (m < 15) { return 'only a few minutes ago'; }
    if (m < 60) { return 'within the hour'; }
    var h = Math.round(m / 60);
    if (h < 2) { return 'about an hour ago'; }
    if (h < 24) { return 'about ' + h + ' hours ago'; }
    var d = Math.floor(m / 1440);
    if (d < 2) { return 'yesterday'; }
    return d + ' days ago';
  }

  /* The words the holder is handed. Nobody is named in them. */
  function wordText(w, now) {
    var hold = holdOfBuilding(w.building);
    var town = hold ? (HOLD_TOWN[hold] || hold) : '';
    var from = town ? 'A runner from the steward\'s office of ' + town + ' finds you with word: '
                    : 'A neighbour finds you with word: ';
    var when = (w.count > 1 ? ' more than once, the last time ' : ' ') + wordWhen(now - w.last);
    if (w.kind === 'office') {
      return (town ? 'A runner from the steward\'s office of ' + town : 'A runner') + ' finds you with word: your claim on ' + nameOf(w.building) +
             ' was ended ' + wordWhen(now - w.last) + '. Your deed and master key no longer work for it. What is inside stays inside, and rent you owed stays owed.';
    }
    var body = w.kind === 'pick'
      ? 'somebody was seen working the lock on the door of ' + nameOf(w.building) + when + '.'
      : 'the deed to ' + nameOf(w.building) + ' was presented at its door' + when +
        ', and the register named somebody else as its holder.';
    var looks = '';
    if (w.looks.length === 1) { looks = ' Whoever it was looked like ' + w.looks[0] + '.'; }
    else if (w.looks.length > 1) {
      looks = ' Those seen looked like ' + w.looks.slice(0, -1).join(', ') + ' and ' +
              w.looks[w.looks.length - 1] + '.';
    }
    var tail = town ? ' The office takes no side. A grievance is for the court.'
                    : ' Nobody here takes a side. A grievance is for the court.';
    return from + body + looks + tail;
  }

  /* Who is in the world, by profile. */
  function onlineByProfile() {
    var here = {};
    var online = [];
    try { online = mp.get(0, 'onlinePlayers') || []; } catch (e) { return here; }
    for (var i = 0; i < online.length; i++) {
      var pid = profileOf(online[i]);
      if (pid) { here[pid] = online[i]; }
    }
    return here;
  }

  /*
    Every word that is due, to a holder who is in the world; the rest wait.
    A word nobody could be handed in keepDays (the lapse) is dropped, and a
    word that has gone out is kept only while the limits still count it: a
    day, or samePickerMinutes when that is longer.
  */
  function wordTick() {
    var now = Date.now();
    var R = wordRules();
    var keepSent = Math.max(86400000, R.pick.samePickerMinutes * 60000);
    var kept = [];
    var changed = false;
    var here = null;
    var list = wordBook.list;
    for (var i = 0; i < list.length; i++) {
      var w = list[i];
      if (w.sent) {
        if (now - w.sent >= keepSent && now - w.last >= keepSent) { changed = true; continue; }
        kept.push(w);
        continue;
      }
      if (now - w.last >= R.keepDays * 86400000) {
        plog('word: the', w.kind, 'word about', nameOf(w.building), 'for profile', w.holder,
             'did not reach them in', R.keepDays, 'days and is dropped');
        changed = true;
        continue;
      }
      kept.push(w);
      if (w.due > now) { continue; }
      if (!here) { here = onlineByProfile(); }
      var to = here[w.holder];
      if (!to) { continue; }
      var line = wordText(w, now);
      w.sent = now;
      changed = true;
      plog('word: the', w.kind, 'word about', nameOf(w.building), 'reached', personName(to),
           '(profile ' + w.holder + ')');
      notify(to, line);
      say(to, line);
    }
    if (changed) {
      wordBook.list = kept;
      save();
    }
  }

  if (g.__thornswoodWordTimer) { try { clearInterval(g.__thornswoodWordTimer); } catch (e) { } }
  g.__thornswoodWordTimer = setInterval(
    guard('wordTick', wordTick), wordRules().everySeconds * 1000);


  // The boards and boxes stood where they should be (#2516), once, at start.
  // The ten second check that was here is gone: a timer repairing state.
  if (g.__thornswoodBoardTimer) { try { clearInterval(g.__thornswoodBoardTimer); } catch (e) { } }
  g.__thornswoodBoardTimer = null;
  standBoards();
  // The woodworking benches beside the forges (#516), once, at start, the same way.
  standBenches();

  /*
    A haul comes down before it is delivered: the hauler's /dropjob, the
    poster's /unpin before anybody has taken it, or a steward's /unpin at the
    posting board, open or taken. `how` is 'drop', 'own' or 'steward'. The
    pay goes back out of the ledger to the poster, held for them while they
    are away (handHaul), and the fee stays. Nothing was delivered, so the
    company's tenth is not taken. Who may has been settled by the caller.
  */
  function cancelHaul(hold, at, n, how, actorId, profileId, toProfile) {
    var pay = Math.floor(Number(n.pay)) || 0;
    var owed = false;
    if (pay > 0) {
      var r = handHaul(hold, n, Number(n.by), pay,
                       'a haul to ' + n.dest + ' taken down, the pay back to ' + n.name, 'back');
      if (r.why) {
        toProfile(profileId, 'That did not work: ' + r.why + ' The haul is still up' +
                  (how === 'drop' ? ', and still yours.' : '.'));
        return true;
      }
      owed = r.owed;
    }
    n.back = pay;
    takedown(hold, at, profileId);
    var later = owed ? ' when they are next in the world' : '';
    var fee = 'The fee is not refunded.';
    var office = how === 'guard' ? 'a guard' : (how === 'jarl' ? 'the ' + seatTitle(hold) : 'a steward');
    plog(how === 'drop' ? (n.takenName || 'the hauler') + ' dropped' : (how === 'own' ? n.name : office) + ' took down',
         'a haul to', n.dest, 'in', hold, 'and', pay, owed ? 'is held for' : 'went back to', n.name);
    if (how === 'own') {
      toProfile(profileId, 'You take the haul down. The ' + pay + ' gold pay comes back to you. ' + fee);
    } else if (how === 'drop') {
      toProfile(profileId, 'You hand the haul to ' + n.dest + ' back. It comes down, and the ' + pay +
                ' gold pay goes back to ' + n.name + later + '. ' + fee);
      if (!owed) {
        toProfile(n.by, (n.takenName || 'The hauler') + ' handed your haul to ' + n.dest + ' back. The ' + pay +
                  ' gold pay is back in your pack. ' + fee);
      }
    } else {
      toProfile(profileId, 'You take ' + n.name + '\'s haul to ' + n.dest + ' down. The ' + pay +
                ' gold pay goes back to them' + later + '. ' + fee);
      if (!owed) {
        toProfile(n.by, office.charAt(0).toUpperCase() + office.slice(1) + ' took your haul to ' + n.dest + ' down. The ' + pay +
                  ' gold pay is back in your pack. ' + fee);
      }
    }
    if (how !== 'drop' && n.taken && Number(n.taken) !== Number(profileId)) {
      toProfile(n.taken, 'The haul to ' + n.dest + ' you took was taken down by ' + office + '. It is off your list.');
    }
    refreshPanel(actorId);
    return true;
  }

  /*
    ------------------------------------------- a sale out of Skyrim

    #1393, docs/systems/trading-company.md "Sales that leave the world". At a
    company event somebody sells a thing out of Skyrim. The company buys it
    through the worker who handles the sale, and the thing leaves the world.
    It does not come back into a chest.

    IT IS A TRADE, ON THE TRADE PANEL. Patrick, 4 Oct: no chat commands for
    anything people do. The worker and the seller open an ordinary trade with
    the key on the look prompt, and the worker presses Buy for the company on
    the panel. The trade block moves it (saleSwap there). These two are the
    company's half of it: the cuts, and who may.

    AN ITEM HAS NO GOLD PRICE OF ITS OWN. The price is the gold the worker
    puts up and the two of them agree to on the panel, the way any trade is
    agreed. Any change to either side takes both agreements back.

    THE CUTS are the company's terms (#512, #2695), and as they ship: the
    worker takes 10% of the price, rounded down, and another 10% leaves the
    server. The seller receives the rest. Under 10 gold neither cut
    is taken and the seller receives the whole price. The price comes out of
    the worker's pack, the company's coin in their hands, and the worker's own
    10% is never taken from it, so the worker pays the price less their cut.
    No coin is created and none goes onto a ledger: the 10% that leaves is
    destroyed. Where the price comes from is asked on #1393.

    WHO MAY. A character on an account the company has taken on: the Discord
    role an application in Discord leads to (__thornswoodIsCompany), or an
    admin testing the chain, the same as a Jarl.
  */
  /*
    A price split by the company's terms (#512, #2695): the worker's cut, the
    cut that leaves, and the seller's rest. null when the terms are not
    loaded, and then the trade block refuses the sale.
  */
  function saleCuts(price) {
    var c = g.__thornswoodCompany;
    if (!c || typeof c.saleCuts !== 'function') { return null; }
    return c.saleCuts(price);
  }

  function inCompany(profileId) {
    var adm = g['__thornswoodIsAdmin'];
    try { if (typeof adm === 'function' && adm(profileId)) { return true; } } catch (e) { }
    var fn = g['__thornswoodIsCompany'];
    try { return typeof fn === 'function' && !!fn(profileId); } catch (e2) { return false; }
  }

  function command(word, parts, actorId, profileId, toProfile, cmd) {
    if (word === '/deed' || word === '/deeds') {
      return deeds(actorId, profileId, toProfile);
    }
    /*
      /claim, /lock and /unlock are what the lock key sends at a door (#1637),
      with the door's id after them, and nobody is told to type them. Each
      answer draws the line at the door again, so the key's next word is the
      one that is true now, whatever this one did.
    */
    if(word==='/jailoffice'){
      if(parts[1]==='look')return true;   // the page opened: teleport.ts draws it again after every one of these
      var door=cellOfId(parts[2]);if(!door){toProfile(profileId,'Choose a known jail cell.');return true;}
      if(parts[1]!=='lock'&&parts[1]!=='unlock')return true;
      return lockCell(actorId,profileId,toProfile,parts[1]==='lock',door,true);
    }
    if (word === '/lock' || word === '/unlock') {
      // At a cell door the key turns the cell's lock (#502), not the jail's.
      var cellAt = cellOfId(parts && parts[1]);
      if (cellAt) {
        lockCell(actorId, profileId, toProfile, word === '/lock', cellAt);
        doorLine(actorId, profileId);
        return true;
      }
      setLock(actorId, profileId, toProfile, word === '/lock');
      doorLine(actorId, profileId);
      return true;
    }
    if (word === '/mold') { return mold(actorId, profileId, toProfile); }
    if (word === '/moldhere') { return moldHere(parts, actorId, profileId, toProfile); }
    // The door under the crosshair, asked about by the front plugin (#6980). See lookedAtDoor.
    if (word === '/doorlook') { return lookedAtDoor(parts, actorId, profileId); }
    // The lock key at a forge, with the forge's id (#1637). See forgeHere.
    if (word === '/key') { return cutKey(actorId, profileId, toProfile, parts); }
    if (word === '/claim') {
      // Only when they are actually at a door. Otherwise this is farming's word
      // and farming answers it, which is what keeps /claim meaning one thing in
      // a field and another on a doorstep without either of them guessing.
      // And the lock key names what it was pressed at (#1636): a plot's id is
      // farming's even a minute after a door, so a farmer who walks out of
      // the house to a field claims the field and not the house.
      if (here(actorId) && !(parts && parts[1] && !doorOfId(parts[1]))) {
        claim(actorId, profileId, toProfile);
        doorLine(actorId, profileId);
        return true;
      }
      return claimAway(parts, actorId, profileId, toProfile);
    }
    // A Jarl gives or takes an office of their hold (#2551): the Office tab sends it.
    if (word === '/office') { return officeCmd(parts, actorId, profileId, toProfile, cmd); }
    if (word === '/evict') { return evict(actorId, profileId, toProfile, cmd, parts); }
    // The world's card on the Office tab, for staff (#513): the world stage block answers it.
    if (word === '/world') {
      var worldStage = g['__thornswoodWorldStage'];
      if (worldStage && typeof worldStage.command === 'function') {
        return worldStage.command(parts, actorId, profileId, toProfile, cmd);
      }
      toProfile(profileId, 'The world stage is not running on this server. Say so in the dev channel.');
      return true;
    }
    if (word === '/dropbox') { return dropboxCmd(parts, actorId, profileId, toProfile); }
    if (word === '/rent') { return rentCmd(parts, actorId, profileId, toProfile, cmd); }
    // The company's terms card on the Office tab, for staff (#512, #2695): the company terms block answers it.
    if (word === '/companyterms') {
      var companyTerms = g['__thornswoodCompany'];
      if (companyTerms && typeof companyTerms.command === 'function') {
        return companyTerms.command(parts, actorId, profileId, toProfile, cmd);
      }
      toProfile(profileId, 'The company\'s terms are not running on this server. Say so in the dev channel.');
      return true;
    }
    if (word === '/sleephere') { return sleepHere(parts, actorId, profileId, toProfile); }
    // Keep it up and Mend on the property page of K (#4564). See upkeep.
    if (word === '/upkeep') { return upkeepCmd(parts, actorId, profileId, toProfile); }
    // Storage (#7471): the line at a container, and the lock key claiming it. See STORAGE.
    if (word === '/storagelook') { return storageLine(actorId, profileId, parts && parts[1]); }
    if (word === '/storage') {
      var storageVerb = String((parts && parts[1]) || '').toLowerCase();
      if (storageVerb === 'claim') {
        storageClaim(actorId, profileId, toProfile, parts[2]);
        return storageLine(actorId, profileId, parts[2]);
      }
      // The holder's lock key at their storage (#9062). See storageLock.
      if (storageVerb === 'lock' || storageVerb === 'unlock') {
        storageLock(actorId, profileId, toProfile, storageVerb === 'lock', parts[2]);
        return storageLine(actorId, profileId, parts[2]);
      }
      return giveUpCmd(['/giveup', 'storage'].concat((parts || []).slice(2)), actorId, profileId, toProfile);
    }
    // Give it up on the property page of K (#7471): a building, a farm or storage. See GIVING A CLAIM UP.
    if (word === '/giveup') { return giveUpCmd(parts, actorId, profileId, toProfile); }
    if (word === '/notice') { return post(parts, actorId, profileId, toProfile, false); }
    if (word === '/job') {
      // Say it is done sends /job done <n> (#2554); a reward is a number, so the two never meet.
      if (String((parts && parts[1]) || '').toLowerCase() === 'done') {
        return jobDone(parts, actorId, profileId, toProfile);
      }
      return post(parts, actorId, profileId, toProfile, true);
    }
    if (word === '/board') { return board(parts, actorId, profileId, toProfile, cmd); }
    if (word === '/take') { return take(parts, actorId, profileId, toProfile); }
    if (word === '/dropjob') { return dropJob(parts, actorId, profileId, toProfile); }
    if (word === '/unpin') { return unpin(parts, actorId, profileId, toProfile); }
    if (word === '/deliver') { return deliver(parts, actorId, profileId, toProfile); }
    if (word === '/haul') { return haulCmd(parts, actorId, profileId, toProfile); }
    return false;
  }

  /*
    A JARL GIVES OR TAKES AN OFFICE OF THEIR HOLD, AND A CHARACTER HOLDS IT
    (#2551).

        /office <court|steward|guard> <hold> <id>      the Jarl names that character
        /office <court|steward|guard> <hold> -<id>     the Jarl takes the office back
        /office hold <office> <hold>                    this character holds an office
                                                        its account's role gives

    Sent by the Office tab of the Esc menu, never typed (Patrick, 4 Oct: no chat
    commands for what people do): Name beside a person in the world, Remove
    beside a holder, and Hold it here beside an office the account holds.
    Patrick, 15 October: that hold's Jarl gives and takes its Court, Steward
    and Guard, for their own hold only, and in the game "the game asks the
    site, and the bot sets the Discord role, so the role stays the one
    truth". And 16 October: the office is one character's.

    NAMING A CHARACTER. The Jarl picks a character in the world, by its
    profile id, because two characters can carry the same name. When its
    account already holds the role, the office simply moves to that
    character. Otherwise the site checks the Jarl's role again and sets the
    role on the character's account with the bot's account, and once it has,
    this character is the one that holds it. The door reads the roles back
    at once (__thornswoodDoorReadNow), which is when it holds in the world:
    the cells follow (pushAll) and both pages are written again.

    TAKING IT BACK takes the role off the account, and the character with it.

    HOLDING IT HERE. A role given in Discord (the bot's panel, or staff for a
    Jarl) names an account and no character, so its holder chooses: the
    Office tab offers it on each of the account's characters, and pressing
    Hold it here makes this one the one that holds it, moving it off another.

    NOTHING IS RETRIED. A change the site or Discord refused is said to the
    Jarl in the site's own words, and pressing again is theirs.
  */
  function officeRole(office, hold) {
    var town = HOLD_TOWN[hold] || hold;
    if (office === 'jarl') { return seatTitle(hold) + ' of ' + town; }
    if (office === 'court') { return town + ' Court'; }
    if (office === 'steward') { return 'Steward of ' + town; }
    return 'Guard of ' + town;
  }

  /* What an office lets its holder do, said to them when it is theirs. */
  function officeDoes(office, hold) {
    var town = HOLD_TOWN[hold] || hold;
    if (office === 'jarl') {
      return 'You name and remove ' + town + '\'s Court, Steward and Guards on the pages of ' + town + ' Court in the Esc menu, ' +
             'keep it as its steward, and take anything out of its drop box.';
    }
    if (office === 'court') {
      return 'You take anything out of ' + town + '\'s drop box and read its records.';
    }
    if (office === 'steward') {
      return 'You end claims and set rent at a door, move ' + town + '\'s notice board, and take anything out of ' +
             'its drop box.';
    }
    return 'The cells of ' + (JAIL_NAME[hold] || 'the hold\'s jail') + ' are yours to lock, and you take down papers and pin wanted ' +
           'posters on ' + town + '\'s notice board.';
  }

  /* This character holds this office for its account, and no other character of the account does. */
  function holdHere(office, hold, pid, name) {
    var key = office + ':' + hold;
    var acct = officeAccountOf(pid);
    var had = officeHeldBy(office, hold, acct);
    if (!law.held[key]) { law.held[key] = {}; }
    law.held[key][acct] = { pid: Number(pid) || 0, name: String(name || 'somebody').slice(0, 60), at: Date.now() };
    saveLaw();
    return had;
  }

  /* /office hold <office> <hold>: this character holds an office its account's role gives. */
  function officeHoldHere(parts, actorId, profileId, toProfile) {
    var office = String((parts && parts[2]) || '').toLowerCase();
    var hold = String((parts && parts[3]) || '').toLowerCase();
    if (OFFICE_KINDS.indexOf(office) === -1 || !Object.prototype.hasOwnProperty.call(HOLD_TOWN, hold)) {
      toProfile(profileId, 'Choose the office on Your office, under Office in the Esc menu.');
      return true;
    }
    var role = officeRole(office, hold);
    if (rolesOfProfile(profileId)[office].indexOf(hold) === -1) {
      toProfile(profileId, office === 'jarl' && jarlClashOf(profileId).indexOf(hold) !== -1
        ? 'Two Discord accounts hold the ' + role + ' role, so neither acts as ' + seatTitle(hold) + ' until staff fix it. Staff have been told.'
        : 'Your account does not hold the ' + role + ' role in Discord.');
      return true;
    }
    if (holdsOffice(profileId, office, hold)) {
      toProfile(profileId, 'This character holds ' + role + ' already.');
      return true;
    }
    var name = personName(actorId);
    var had = holdHere(office, hold, profileId, name);
    pushAll();
    officeRedraw(actorId, had ? had.pid : 0);
    plog('law:', name, '(profile ' + profileId + ') holds', role, 'for their account' +
         (had ? ', in place of ' + had.name + ' (profile ' + had.pid + ')' : ''));
    return true;
  }

  /* done, when given, is told whether the office was given or taken, once that is known. */
  function officeCmd(parts, actorId, profileId, toProfile, cmd, done) {
    done = typeof done === 'function' ? done : function () { };
    var office = String((parts && parts[1]) || '').toLowerCase();
    if (office === 'hold') { return officeHoldHere(parts, actorId, profileId, toProfile); }
    // A steward grants the free building at the door (#6894). See grant.
    if (office === 'grant') { return grant(parts, actorId, profileId, toProfile, cmd); }
    if (office === 'take') { return takeBack(parts, actorId, profileId, toProfile, cmd); }
    var hold = String((parts && parts[2]) || '').toLowerCase();
    var arg = String((parts && parts[3]) || '').trim();
    if (!Object.prototype.hasOwnProperty.call(OFFICE_GIVEN, office) ||
        !Object.prototype.hasOwnProperty.call(HOLD_TOWN, hold)) {
      toProfile(profileId, 'A Jarl gives the Court, a Steward and Guards of their own hold, on its court\'s pages in the Esc menu.');
      return true;
    }
    var town = HOLD_TOWN[hold];
    // Staff name them in any hold (Patrick, R239), as they did on the Discord panel this took the place of.
    var asStaff = !isJarlOf(profileId, hold) && isStaffHere(profileId);
    var seat = officeRole('jarl', hold);
    var giver = asStaff ? 'Staff' : 'The ' + seat;
    if (!asStaff && !isJarlOf(profileId, hold)) {
      toProfile(profileId, jarlClashOf(profileId).indexOf(hold) !== -1
        ? 'Two Discord accounts hold the ' + seat + ' role, so neither acts as ' + seatTitle(hold) + ' until staff fix it. ' +
          'Staff have been told.'
        : 'Only the ' + seat + ' or staff give its offices.');
      return true;
    }
    var take = arg.charAt(0) === '-';
    var pid = Number(take ? arg.slice(1) : arg) || 0;
    if (!(pid > 0) || Math.floor(pid) !== pid) {
      toProfile(profileId, 'Pick somebody on the court\'s pages in the Esc menu.');
      return true;
    }
    var role = officeRole(office, hold);
    var them = onlineActorOf(pid);
    var who = them ? personName(them) : 'Profile ' + pid;
    var jarlName = personName(actorId);
    var told = function () {
      pushAll();
      officeRedraw(actorId, pid);
      if (onlineActorOf(pid)) {
        toProfile(pid, take ? giver + (asStaff ? ' take' : ' takes') + ' the ' + role + ' office back from you.'
                            : giver + (asStaff ? ' name' : ' names') + ' this character ' + role + '. ' + officeDoes(office, hold));
      }
    };
    // The account already holds the role: the office moves to this character, and Discord has nothing to change.
    if (!take && rolesOfProfile(pid, true)[office].indexOf(hold) !== -1) {
      if (holdsOffice(pid, office, hold) || (officeHeldBy(office, hold, officeAccountOf(pid)) || {}).pid === pid) {
        toProfile(profileId, who + ' holds ' + role + ' already.');
        done(true);
        return true;
      }
      var had = holdHere(office, hold, pid, who);
      plog('law:', giver, '(' + jarlName + ', profile ' + profileId + ') names', who, '(profile ' + pid + ')',
           role + ', a role their account holds' + (had ? ', in place of ' + had.name + ' (profile ' + had.pid + ')' : ''));
      if (had && had.pid !== pid) { officeRedraw(actorId, had.pid); }
      told();
      done(true);
      return true;
    }
    var ask = g['__thornswoodAskSite'];
    if (typeof ask !== 'function') {
      toProfile(profileId, 'This server cannot ask the site, so no office changes here.');
      return true;
    }
    plog('law:', giver, '(' + jarlName + ', profile ' + profileId + ') asks the site to',
         take ? 'take ' + role + ' from' : 'give ' + role + ' to', who, '(profile ' + pid + ')');
    ask('/api/office', { by: Number(profileId) || 0, byName: jarlName, who: pid, whoName: who,
                         office: office, hold: hold, give: !take }, function (why, doc) {
      var said = (doc && typeof doc.said === 'string') ? doc.said : '';
      if (why || !doc || doc.ok !== true) {
        plog('law: the site did not change', role, 'for profile', pid + ':', why || said || 'no answer');
        toProfile(profileId, said || ('The office did not change: ' + (why || 'the site did not say why') + '.'));
        done(false);
        return;
      }
      // Who holds it in the game: the character named; and nobody of that account once it is taken back.
      if (take) {
        var row = law.held[office + ':' + hold];
        if (row && row[officeAccountOf(pid)]) { delete row[officeAccountOf(pid)]; saveLaw(); }
      } else {
        holdHere(office, hold, pid, who);
      }
      plog('law:', giver, '(profile ' + profileId + ')', take ? 'took ' + role + ' from' : 'gave ' + role + ' to',
           who, '(profile ' + pid + '); the role is set in Discord');
      toProfile(profileId, said);
      var readNow = g['__thornswoodDoorReadNow'];
      var after = function (read) {
        if (!read) {
          toProfile(profileId, 'The game reads the new role at its next look at the site, within five minutes.');
        }
        told();
        done(true);
      };
      if (typeof readNow === 'function') { readNow(function (ok) { after(!!ok); }); } else { after(false); }
    });
    return true;
  }

  /*
    The Office tab again (#1638): the K panel of whoever pressed, and of the
    person an office was given or taken from, when they are in the world, so
    the page in front of each of them says what is true now.
  */
  function officeRedraw(actorId, pid) {
    redrawPanel(actorId);
    var them = pid ? onlineActorOf(pid) : 0;
    if (them && them !== actorId) { redrawPanel(them); }
  }

  /*
    ------------------------------------------------------------- STORAGE

    A CHEST OF YOUR OWN, CLAIMED AT THE CHEST (#7471). Patrick, 28 Nov,
    in #test-findings: "We need to add a feature to claim storages, for
    people to unclaim storage, properties, and farms, staff to be able to
    unclaim people's storages properties and farms".

    Storage is a container the world already has: a chest, a barrel, a
    sack, a wardrobe. Look at one and the lock key's line says Claim this
    as your storage when it may be claimed, and the key claims it, with
    nothing typed. Claiming it locks it, for everyone (#9062, Patrick, 14
    Dec: "let's make it so that players can lock their claimed storages").
    Its holder unlocks it and locks it again with the lock key at it
    (storageLock), and anybody else has to pick the lock, which opens it for
    everybody, the way a house's lock works (HOW A LOCK WORKS HERE). A bench
    in the building that holds it does not draw from it for anybody but its
    holder (stockFor). Nothing in it moves when it is claimed or given up.

    What may be claimed, and why each of the others may not:
      - a container placed by the plugins. One the server set down (a
        piece of furniture, a board's drop box) has no plugin record to
        keep a claim on, and furniture is the building's;
      - outside a dungeon, a cave or a sewer, whose chests fill again from
        the place's tier for whoever comes next (the dungeon loot block);
      - not in the room new characters are made in (isCreationRoom);
      - in a palace or a jail, only by that hold's Steward, and it is not
        the one storage they claim of their own (stewardsStorage). Patrick,
        23 December 2026: "the storage inside of the palces, and dungeons and
        jail cells should also only be claimable by a steward";
      - not a trade ship's or a cart stop's crate, which opens its panel;
      - not in a building somebody holds, nor in its yard: what is there
        is its holder's already (#6883), and the holder's own chests need
        no claim of their own: they open for the holder and whoever has
        the building's key, and nobody else (#9507, WHAT STANDS IN A HELD
        BUILDING, and WHOSE STORAGE A HOUSE'S IS).

    A character claims one storage of their own, the way they claim one
    property (#6894), and it lapses on the same clock: 14 real days after
    the holder last opened it. The register is the property register's
    storage, keyed by the container's form by plugin (#6245), and each row
    is whose it is, the name they claimed it under, when, when they last
    opened it, its cell and the words it is called by.

    GIVING ONE UP is Give it up on its card on the property page of K, for
    storage, a building and a farm alike, and it asks twice. Staff end any
    of them with /unclaim (the staff block), and every one is a line in the
    staff log.
  */
  var STORAGE_PER_CHARACTER = 1;
  var STORAGE_REACH = 400;   // the same reach as a door for the mold key: standing at it

  function loadStorage() {
    var out = {};
    var raw = registerRead.doc && registerRead.doc.storage;
    if (!raw || typeof raw !== 'object') { return out; }
    var kept = 0, dropped = 0;
    for (var k in raw) {
      if (!Object.prototype.hasOwnProperty.call(raw, k) || k === '__proto__') { continue; }
      var c = raw[k];
      var by = c && typeof c === 'object' ? (Number(c.by) || 0) : 0;
      var at = by ? (Number(c.at) || 0) : 0;
      // Only a container by its plugin: a server's own id has no colon (#6245).
      if (!by || !at || !/^[0-9a-f]{1,8}:.+$/i.test(k)) { dropped++; continue; }
      out[k] = { by: by, name: String(c.name || 'somebody'), at: at, touched: Number(c.touched) || at,
                 cell: String(c.cell || ''), label: String(c.label || 'Storage') };
      kept++;
    }
    if (dropped) { plog('dropped', dropped, 'storage row(s) that were not claims'); }
    if (kept) { plog('read', kept, 'storage claim(s)'); }
    return out;
  }

  /*
    Who holds this storage, or null. The lapse is answered here, the way
    holderOf answers a building's: reading it is what drops it.
  */
  function storageHolder(desc) {
    desc = String(desc || '');
    if (!desc || !Object.prototype.hasOwnProperty.call(storage, desc)) { return null; }
    var c = storage[desc];
    var days = lapseDays();
    if (days > 0 && (Date.now() - c.touched) > days * 86400000) {
      delete storage[desc];
      save();
      // Its lock goes with the claim, as a building's does (claimEnded).
      turnLock(desc, false);
      plog('the storage', c.label, 'held by', c.name, 'lapsed after', days, 'days with nobody opening it');
      return null;
    }
    return c;
  }

  /*
    NO STORAGE IN ANY PART OF ANY DUNGEON (#8614, Patrick, 10 Dec 2026).
    A room the loot table gives a tier, and every other interior the
    location records make part of a dungeon, cave or sewer: the
    population build lists those as dungeonCells, so a room with no tier
    and nobody in it is still a dungeon room.
  */
  var dungeonRooms = null;
  function isDungeonRoom(cell) {
    if (!dungeonRooms) {
      var rooms = Object.create(null);
      var data = null;
      try { data = typeof NPC_POPULATION_DATA !== 'undefined' ? NPC_POPULATION_DATA : null; } catch (e) { data = null; }
      var list = (data && Array.isArray(data.dungeonCells)) ? data.dungeonCells : [];
      for (var i = 0; i < list.length; i++) { rooms[String(list[i]).toLowerCase()] = true; }
      // Only kept once the table has them, so a gamemode loaded before its
      // tables asks again.
      if (list.length) { dungeonRooms = rooms; } else { return false; }
    }
    return dungeonRooms[String(cell || '').toLowerCase()] === true;
  }

  function isPublicDungeonSpace(cell) {
    if (!cell || cleared().heldRoom(cell)) { return false; }
    var loot = g.__thornswoodDungeonLoot;
    if (loot && typeof loot.tierOf === 'function' && loot.tierOf(cell) > 0) { return true; }
    // A dungeon that is a world of its own, the Tribune (#10189) and Blackreach, is a dungeon place.
    return isDungeonPlace(cell) || isDungeonRoom(cell);
  }
  /* This container stands in a dungeon, on the ground of one outdoors, or is a dungeon's or a camp's own out in the world. */
  function inDungeon(id, cell) {
    if (isPublicDungeonSpace(cell)) { return true; }
    var loot = g.__thornswoodDungeonLoot;
    try {
      return isDungeonGround(cell, mp.get(id, 'pos')) || !!(loot && loot.roomOfChestOutdoors && loot.roomOfChestOutdoors(mp.getDescFromId(id)));
    } catch (e) { return false; }
  }

  /* The storage this person can use as private storage, by its form by plugin. */
  function storageHeldBy(profileId) {
    var out = [];
    if (!profileId) { return out; }
    for (var d in storage) {
      if (!Object.prototype.hasOwnProperty.call(storage, d)) { continue; }
      var c = storageHolder(d);
      if (c && c.by === profileId && !isPublicDungeonSpace(c.cell)) { out.push(d); }
    }
    return out;
  }

  /* Its rows for the property page of K: the words, the days it has left, and the form to give it up by. */
  function storageOf(profileId) {
    var days = lapseDays();
    return storageHeldBy(profileId).map(function (d) {
      var c = storage[d];
      var left = days > 0 ? days * 86400000 - (Date.now() - c.touched) : 0;
      return { s: d, name: c.label, days: Math.max(0, Math.ceil(left / 86400000)), since: c.at,
               lapses: days > 0 ? c.touched + days * 86400000 : 0, where: HOLD_TOWN[holdOfBuilding(c.cell)] || '',
               at: spotOf(c.cell, [0, 0, 0], c.label) };
    });
  }

  /* A container by its plugin (#6245), or '' when the engine has no descriptor for it. */
  function containerDesc(id) {
    var n = Number(id) >>> 0;
    if (!n) { return ''; }
    try { return String(mp.getDescFromId(n) || ''); } catch (e) { return ''; }
  }

  /* What the place of a container, a board or a person is called: its room, or the ground it is on. */
  function storagePlace(cell, pos) {
    if (cell && Object.prototype.hasOwnProperty.call(BUILDING_NAME, cell)) { return placeOf(cell); }
    var named = '';
    var f = g.__thornswoodPlaceName;
    try { named = typeof f === 'function' ? String(f(cell, pos) || '') : ''; } catch (e) { named = ''; }
    return named || 'the open';
  }

  /* Where a container by its plugin stands, or null when the world has none. */
  function containerPos(desc) {
    try { return mp.get(idOf(desc), 'pos') || null; }
    catch (e) { plog('could not read where the container', desc, 'stands:', e); return null; }
  }

  /*
    WHOSE STORAGE A HOUSE'S IS. Patrick, 23 December 2026: "SOmeone who has a
    claim over a property should automically gain the claim of all the
    storage inside of said property or like if it's on the proch of a
    builing or something". So a container is a held building's when it stands

      - in the building's own room;
      - in a room that goes with it (outerRoom): a cellar, an upstairs,
        unless somebody holds that room by itself, or it is a jail;
      - outdoors, on its porch or in its yard: no building's street door is
        nearer, and it is within YARD_REACH of that door, or CITY_YARD inside
        a walled city (yardOf). What stands at a market stall is the market's.
        A container the server set down outdoors is nobody's yard: the drop
        box stands on a board and a camp is its owner's.

    houseOf answers which building that is, held or not, and storageHouse the
    one that is held. Doors never move, so where they stand is read once. The
    engine loads a door the first time it is asked for (WorldState
    LookupFormById), so the first read finds every one of them.

    HOW FAR A YARD GOES. Until 27 December it was a porch of seven metres on
    the door's own floor, and Patrick asked for "all of the storages inside of
    said buiolding and on the porch or whatever". Of the 2,536 containers the
    plugins stand outdoors within 3,000 units of a street door, that left out
    2,000: the sacks in a barn, the barrels round the back, a balcony's, a
    fort's in its bailey. They thin out steadily to 2,500 units, about 35
    metres, and beyond it are camps and roadsides. Inside a walled city what
    is further than 1,000 stands in the streets and the market, which are
    everybody's. Build-HoldPlaces.py gives a gate to a building in the same
    reach.
  */
  var YARD_REACH = 2500, CITY_YARD = 1000, OUTSIDE_THE_WALLS = '3c:Skyrim.esm';
  /* A cellar is a room called one. Seven have a hatch on the street of their own (Dead Man's Drink's). */
  var CELLAR = /\b(cellar|basement)\b/i;
  var houseDoors = null;
  function doorsStand() {
    if (houseDoors) { return houseDoors; }
    var at = { street: Object.create(null), city: Object.create(null), outer: Object.create(null), behind: Object.create(null), stands: Object.create(null) };
    var from = Object.create(null), hatch = Object.create(null);
    for (var d in BUILDING_BY_DOOR) {
      if (!Object.prototype.hasOwnProperty.call(BUILDING_BY_DOOR, d)) { continue; }
      var b = buildingOf(d), id = idOf(d), cell = '', pos = null;
      if (!id) { continue; }
      try { cell = String(mp.get(id, 'worldOrCellDesc') || ''); pos = mp.get(id, 'pos'); } catch (e) { plog('could not read where the door', d, 'stands:', e); continue; }
      if (!cell) { continue; }
      // One door in each room, wherever it leads: a cellar's only door goes up into the house.
      if (pos && isRoom(cell) && !at.stands[cell]) { at.stands[cell] = pos; }
      // A gate has no inside, so nothing is in it or around it. A city's entrance has one leaf inside the walls.
      if (isGate(BUILDING_BY_DOOR[d])) {
        if (isCityEntrance(BUILDING_BY_DOOR[d])) { at.city[cell] = true; }
        continue;
      }
      cell = cleared().wholeOf(cell);
      if (cell === b) { continue; }
      // A sewer's grate in a street, or a cave's mouth behind a farm, has no yard: what stands by it is the nearest building's.
      if (!isRoom(cell) && pos && (!isDungeonPlace(b) || cleared().placeOf(b))) {
        if (!at.street[cell]) { at.street[cell] = []; }
        at.street[cell].push({ b: b, pos: pos });
        if (!hatch[b]) { hatch[b] = { world: cell, pos: pos }; }
      }
      // A way out leads into nothing, and a door to a dungeon under it makes a cellar no less the house's.
      if (wayOut(d) || (isDungeonPlace(cell) && !cleared().placeOf(cell))) { continue; }
      if (!from[b]) { from[b] = []; }
      if (from[b].indexOf(cell) < 0) { from[b].push(cell); }
    }
    Object.keys(from).forEach(function (room) {
      var outer = from[room].length === 1 && isRoom(from[room][0]) ? from[room][0]
        : CELLAR.test(shippedName(room)) ? cellarOf(room, from[room].filter(isRoom), hatch[room], at.street) : '';
      // What is nobody's goes with no building (the sewer under Riften's jail).
      if (!outer || placeIs(room) === 'nobody' || (isStewardsClaim(room) && !isStewardsClaim(outer))) { return; }
      // A jail behind a barracks (Falkreath's, Dawnstar's and Morthal's) is its Steward's, whoever they give the barracks to.
      if (jailOfBuilding(room) && !isPalace(outer) && !jailOfBuilding(outer)) { return; }
      at.outer[room] = outer;
      if (!at.behind[outer]) { at.behind[outer] = []; }
      at.behind[outer].push(room);
    });
    delete at.city[OUTSIDE_THE_WALLS];
    houseDoors = at;
    return at;
  }
  /*
    The building a cellar with a hatch outdoors is under: the one it has a
    door into, else the nearest in reach of the hatch, one it is called after
    first (the Windpeak Inn's hatch stands nearer a lodger's room).
  */
  function cellarOf(cellar, joined, hatch, street) {
    if (joined.length || !hatch) { return joined.length === 1 ? joined[0] : ''; }
    var near = nearestDoors(street, hatch.world, hatch.pos, YARD_REACH).filter(function (b) { return b !== cellar && !CELLAR.test(shippedName(b)); });
    var called = shippedName(cellar).replace(/^the /i, '').split(' ')[0];
    return near.find(function (b) { return shippedName(b).replace(/^the /i, '').split(' ')[0] === called; }) || near[0] || '';
  }
  /* A gate is named after a door of its own, and a room never is. */
  function isGate(site) { return site.indexOf('gate:') === 0 || BUILDING_BY_DOOR[site] === site; }
  function isRoom(cell) { return Object.prototype.hasOwnProperty.call(BUILDING_NAME, cell); }
  /* The building a room goes with, or ''. */
  function outerRoom(room) { return doorsStand().outer[room] || ''; }
  /* A room's holder, or the holder of the building it is entered from: the building held, or ''. */
  function heldAround(room) {
    var seen = [];
    room = cleared().wholeOf(room);
    while (room && seen.indexOf(room) < 0 && !nobodysPlace(room)) {
      if (holderOf(room)) { return room; }
      seen.push(room);
      room = outerRoom(room);
    }
    return '';
  }
  /* Every room behind a held building that nobody holds by itself. */
  function roomsBehind(building) {
    var out = [], next = [building], behind = doorsStand().behind;
    while (next.length) {
      (behind[next.pop()] || []).forEach(function (room) {
        if (out.indexOf(room) >= 0 || room === building || nobodysPlace(room) || holderOf(room)) { return; }
        out.push(room);
        next.push(room);
      });
    }
    return out;
  }
  /* The buildings with a street door in reach of this spot outdoors, the nearest first. */
  function nearestDoors(street, world, pos, reach) {
    var found = [];
    (street[world] || []).forEach(function (door) {
      var dx = door.pos[0] - pos[0], dy = door.pos[1] - pos[1], dz = door.pos[2] - pos[2], far = dx * dx + dy * dy + dz * dz;
      if (far <= reach * reach) { found.push({ b: door.b, far: far }); }
    });
    return found.sort(function (a, b) { return a.far - b.far; }).map(function (x) { return x.b; });
  }
  /* The building whose porch or yard this spot outdoors is, or ''. */
  function yardOf(world, pos) {
    var stand = doorsStand();
    return pos ? nearestDoors(stand.street, world, pos, stand.city[world] ? CITY_YARD : YARD_REACH)[0] || '' : '';
  }
  /* What stands at a market stall is its keeper's or anybody's, never the house behind it (market-stalls.ts has where they are). */
  function atAStall(world, pos) {
    var market = g.__thornswoodStalls, stalls = market && market.table ? market.table() : {};
    return Object.keys(stalls).some(function (id) {
      var st = stalls[id];
      return st.world === world && Math.hypot(st.pos[0] - pos[0], st.pos[1] - pos[1], st.pos[2] - pos[2]) <= st.reach;
    });
  }

  /* The building or place this container stands in or around, held or not, or ''. */
  function houseOf(id) {
    var cell = '', pos = null;
    try { cell = String(mp.get(id, 'worldOrCellDesc') || ''); pos = mp.get(id, 'pos'); } catch (e) { return ''; }
    if (!cell) { return ''; }
    if (isRoom(cell) || holderOf(cell)) { return cleared().wholeOf(cell); }
    if ((Number(id) >>> 0) >= 0xff000000 || isPublicDungeonSpace(cell)) { return ''; }
    // The ground of a fort or camp with a rule goes with it (#9586), and a dungeon's with nobody.
    var ruled = cleared().groundAt(cell, pos);
    if (ruled) { return ruled.rule.chest ? '' : ruled.key; }
    return isDungeonGround(cell, pos) || atAStall(cell, pos) ? '' : yardOf(cell, pos);
  }
  /* The held building this container belongs to, or ''. */
  function storageHouse(id) {
    var house = houseOf(id);
    return house ? heldAround(house) : '';
  }

  /* The building only its hold's Steward claims that this container belongs to, or '': its storage is the Steward's too. */
  function stewardsStorage(desc) {
    var id = idOf(desc), house = id ? houseOf(id) : '';
    return house && isStewardsClaim(house) ? house : '';
  }
  /* The storage somebody claimed of their own, which leaves out what they claimed as Steward. */
  function ownStorageOf(profileId) {
    return storageHeldBy(profileId).filter(function (d) { return !stewardsStorage(d); });
  }

  /*
    A BUILDING THAT IS CLAIMED TAKES ITS STORAGE WITH IT. Somebody may have
    claimed a chest in it, or in its yard, while nobody held the building.
    That claim ends, and what is in the chest goes back to whoever claimed it,
    into their pack when they are next in the world, so nobody loses a thing
    because somebody else claimed the house. A chest the new holder claimed
    themselves is simply the house's now, with everything left in it.
  */
  function houseTakesStorage(building) {
    var held = holderOf(building);
    if (!held) { return; }
    Object.keys(storage).forEach(function (desc) {
      var id = idOf(desc), c = storageHolder(desc);
      if (!c || !id || storageHouse(id) !== building) { return; }
      if (c.by !== held.by) {
        storageBack(desc, held.name + ' holds ' + placeOf(building) + ' now, so ' + c.label + ' is no longer yours. What was in it is in your pack.');
        return;
      }
      delete storage[desc];
      if (!save()) { storage[desc] = c; return; }
      turnLock(desc, false);
      plog(c.label, '(' + desc + ') goes with', nameOf(building) + ', which', held.name, 'holds');
    });
  }

  /*
    A CHEST EMPTIED BACK TO WHOEVER CLAIMED IT. Two stores change: the
    register, which owes them what was in it (OWED INTO A PACK, #4258), and
    the chest, which the engine saves on its own clock. A server that stopped
    between the two would come back with the things in both. So the register
    is written first, with a mark in emptied[chest], and the chest is given
    the same mark in the turn it is emptied, so the engine saves both or
    neither. At the next start a chest without its mark was never saved empty,
    and is emptied then (emptiedAtStart).
  */
  var EMPTIED = 'thornswoodStorageEmptied';
  try {
    mp.makeProperty(EMPTIED, { isVisibleByOwner: false, isVisibleByNeighbors: false, updateOwner: '', updateNeighbor: '' });
  } catch (e) { plog('could not make', EMPTIED + ':', e); }

  function storageBack(desc, line) {
    var c = storage[desc], id = idOf(desc), things = [];
    try { things = ((mp.get(id, 'inventory') || {}).entries || []).filter(function (e) { return e && e.count > 0; }); }
    catch (e) { plog('could not read', c.label, '(' + desc + ') to give it back, so it stays claimed:', e); return false; }
    things = JSON.parse(JSON.stringify(things));
    if (!things.every(function (e) { return propertyBase(e.baseId) && Number.isInteger(e.count); })) {
      plog(c.label, '(' + desc + ') holds a thing the register cannot keep, so it stays claimed');
      return false;
    }
    var key = String(c.by), had = emptied[desc], owed = null;
    if (things.length) { owed = oweRow(c.by, things, line); emptied[desc] = owed.id; }
    delete storage[desc];
    if (!save(true)) {
      storage[desc] = c;
      if (owed) {
        owing[key].splice(owing[key].indexOf(owed), 1);
        if (!owing[key].length) { delete owing[key]; }
        if (had) { emptied[desc] = had; } else { delete emptied[desc]; }
      }
      return false;
    }
    if (owed) { emptyChest(desc); } else if (onlineActorOf(c.by)) { tellPerson(c.by, line.replace(/ What was in it.*$/, '')); }
    turnLock(desc, false);
    plog(c.label, '(' + desc + '), claimed by', c.name + ', ended:', things.length, 'thing(s) owed back to them');
    return true;
  }
  function emptyChest(desc) {
    var id = idOf(desc);
    mp.set(id, EMPTIED, emptied[desc]);
    mp.set(id, 'inventory', { entries: [] });
  }
  function emptiedAtStart() {
    var done = 0;
    Object.keys(emptied).forEach(function (desc) {
      var id = idOf(desc);
      if (!id) { return; }
      if (mp.get(id, EMPTIED) === emptied[desc]) { delete emptied[desc]; done++; } else { emptyChest(desc); }
    });
    if (done) { save(); }
  }

  /*
    The rooms the dungeon rule had opened to everybody in the build Main ran
    before these rules (1.3.288): every room of its tier table, and every
    dungeon room of its population table. They are written out because both
    tables name more rooms now (#10823), and what lies in one of those is
    still somebody's. Dev opened one room more, White River Watch, and its
    own step has ended the storage there. The step below reads this and takes
    it along when it goes.
  */
  var OPEN_BEFORE = {
    'dawnguard.esm':
      'eb7 eb8 140a 285a 285b 285d 3bf0 4346 5734 5eaa 5eab 6429 7066 8995 8e52 a903 10a8b',
    'dragonborn.esm':
      '142e2 142ed 142ee 142ef 142f0 142f1 142f3 142f4 142f6 142f7 142f8 142f9 142fa 142fb ' +
      '142fc 173b2 173b3 184f0 19cd7 1a7a8 1bbfb 1be37 1c080 1d502 1dd03 1dd04 1e8cc 1ede2 ' +
      '24cad 26e93 3109d 3377b 34fd2 35a22 36798 3929e 39eac 3b065 3c7f5',
    'skyrim.esm':
      '1382e 13901 13909 13978 13a8a 151f2 151f3 151f4 151f5 151f6 151fa 151fb 151fc 15201 ' +
      '15206 15208 1520a 15210 15215 1521b 1521c 15220 15223 15224 15226 15227 15229 1522a ' +
      '1522f 15230 15231 15233 15235 15237 15239 1523c 1523d 1523f 15251 15253 15254 15255 ' +
      '15257 15258 1525d 1525f 15261 15262 15265 15267 15268 15269 1526a 1526b 1526c 1526d ' +
      '1526e 1526f 15274 1527e 1527f 15280 15281 15282 15283 15284 15288 1528a 1528c 15290 ' +
      '15294 15295 15296 1529c 1529d 1529f 152a0 152a1 152a2 152a5 152a7 152a8 152ad 152ae ' +
      '152af 152b1 152b7 152ba 152bb 152be 152c0 152c1 152c3 161e7 161f5 161f6 16200 16ea1 ' +
      '198dd 1aec3 1b147 1b7c0 1cdd9 1d09a 1f358 1f359 1fc66 2031a 21594 216bb 227b9 22f52 ' +
      '22f53 2471a 25195 25e24 261c6 263ef 275d8 275d9 27d1c 27f1a 28edf 2954c 2954d 2a03a ' +
      '2bcd7 2c778 2c779 2d4e3 2d524 2d525 2d5d1 2e760 2f83d 2f83e 2fd85 30442 317e7 336fb ' +
      '33779 33d68 35299 3538d 35604 361f9 361fa 371dd 371de 37b76 3b696 3b698 3cbcb 3dd34 ' +
      '3e908 3fc8f 3ff10 41777 4401b 446bf 4624f 466cb 471dc 47817 4b8fb 4c6dd 52390 5258c ' +
      '527f2 52cb5 52feb 54226 54b6f 54b70 54d0e 55215 56c1b 571b4 58663 58b4c 58b4d 5912d ' +
      '59398 597d4 5a01a 5a856 5a857 5f536 65ab6 67f2a 681dd 68b99 69858 6ccbb 6e2ac 7144c ' +
      '7284e 75669 7614c 78124 79f9f 7bc27 7bef7 7bef8 7fcdd 81972 81dec 83559 8b84d 8cdee ' +
      '91872 94322 94bab 9aa4a a013b a0877 a1a61 a1bfd a5a71 a73f4 a87c5 a9194 aa20c ab531 ' +
      'abd31 ac5d2 ae783 af227 b29d4 b29d5 b29d6 b6be6 bbb2f be46a c9dab d9dc7 dbf12 dd216 ' +
      'ddf7c ed8e0 eec53 eec55 f2cab',
    'thornswood-content.esp':
      '200000 204000 204001 208000 208001 20c000 210000 214000 218000 218001 21c000 220000 ' +
      '224000 224001 228000 228001 22c000 22c001 230000 230001 234000 234001 238000 23c000 ' +
      '240000 244000 248000 24c000 250000 254000 258000 258001 25c000 25c001 260000 264000 ' +
      '268000 26c000 270000 274000 278000 27c000 280000 284000 288000 28c000 290000 294000 ' +
      '298000 29c000 2a0000 2a4000 2a4001 2a8000 2ac000 2b0000 2b4000 2b8000 2bc000 2c0000 ' +
      '2c4000 2c8000 2c8001 2cc000 2cc001 2d0000 2d0001 2d4000 2d8000 2dc000 2e0000 2e0001 ' +
      '2e4000 2e4001 2e8000 2e8001 2ec000 2ec001 2ec002 2f0000 2f0001 2f0002 2f4000 2f4001 ' +
      '2f4002 2f8000 2f8001 2f8002 2fc000 2fc001 2fc002 2fc003 300000 300001 300002 300003 ' +
      '304000 304001 304002 304003 308000 308001 30c000 30c001 310000 310001 314000 314001 ' +
      '318000 31c000 31c001 320000 324000 328000 328001'
  };
  function openBefore(cell) {
    var at = String(cell).toLowerCase().split(':');
    return (' ' + (OPEN_BEFORE[at[1]] || '') + ' ').indexOf(' ' + at[0] + ' ') >= 0;
  }

  /*
    THE CLAIMS THAT STOOD BEFORE THESE RULES, once, at the first start with
    them (steps.placeRules), and gone from the next release:
      - a claim on a place nobody may hold ends, its doors unlock, and rent
        owed on it stays owed. So does one on a dungeon that is claimed by a
        rule now, or on one room of such a place (#9586), and one on a gate
        that goes with a building;
      - a chest claimed in a dungeon ends. One that was somebody's until now
        is given back what is in it; one the dungeon rule already opened to
        everybody holds the dungeon's own loot, which stays. Which rooms that
        rule had opened is read from OPEN_BEFORE, never from today's tables:
        a room that became a dungeon's after these rules was still
        somebody's storage when they came;
      - a chest in a building somebody holds, or in its yard, goes with the
        building, and what is in it goes back (houseTakesStorage).
    A jail somebody holds without being its Steward stays theirs until it
    lapses or is evicted, as a palace's claim did (#5969).
  */
  // ONE-TIME #10723: Main has not run it yet.
  function claimRulesOnce() {
    if (steps.placeRules) { return; }
    var ended = [];
    Object.keys(claims).forEach(function (b) {
      var ruled = cleared().placeOf(b);
      var goesWith = ruled || siteOf(b) === b ? '' : siteOf(b);
      if (!goesWith && (ruled ? ruled.key === b && !isPublicDungeon(b) : !nobodysPlace(b))) { return; }
      keepOwed(b, claims[b], Date.now());
      plog('the claim of', claims[b].name, 'on', nameOf(b), 'ends:', goesWith ? 'it goes with ' + nameOf(goesWith) : 'nobody may hold it');
      delete claims[b];
      ended.push(b);
    });
    Object.keys(storage).forEach(function (desc) {
      var c = storageHolder(desc);
      if (!c || !idOf(desc) || !inDungeon(idOf(desc), c.cell)) { return; }
      if (!openBefore(c.cell)) {
        storageBack(desc, c.label + ' is in a dungeon, which nobody claims now. What was in it is in your pack.');
        return;
      }
      delete storage[desc];
      turnLock(desc, false);
    });
    Object.keys(claims).forEach(houseTakesStorage);
    steps.placeRules = Date.now();
    if (!save(true)) { delete steps.placeRules; return; }
    ended.forEach(claimEnded);
    pushAll();
  }
  // END ONE-TIME #10723

  // ONE-TIME #10717: Main has not run it yet.
  /*
    THE CELLS LOCKED WHILE THEIR DOOR STOOD OPEN, once, at the first start
    with this, and gone from the next release (#10717). Until 24 December the
    server kept such a door as open and locked. Every game near it swung the
    door it had just locked, several times a second, and one whose person
    could pick the lock would have opened it for everybody. A lock shuts its
    door now, so each of these is locked again.
  */
  function shutCellsOnce() {
    if (steps.shutCells) { return; }
    Object.keys(law.cells).forEach(function (cell) {
      if (law.cells[cell] !== true) { return; }
      cellDoors(cell).forEach(function (d) {
        if (!lockedNow(d) || mp.get(idOf(d), 'isOpen') !== true) { return; }
        if (turnLock(d, true)) { plog('law: cell door', d, 'was locked while it stood open, and is shut now'); }
      });
    });
    steps.shutCells = Date.now();
    if (!save(true)) { delete steps.shutCells; }
  }
  // END ONE-TIME #10717

  /*
    The container this press or look is about, and whether it may be
    claimed: { desc, cell, pos, why, house }, why '' when it may, house the
    held building it belongs to, or null when it is not a container at all.
  */
  function storageAt(refrId, profileId) {
    var id = Number(refrId) >>> 0;
    if (!id) { return null; }
    var base = '';
    try { base = String(mp.get(id, 'baseDesc') || ''); } catch (e) { return null; }
    if (!base || typeof kindIsContainer !== 'function' || !kindIsContainer(base)) { return null; }
    var desc = '', cell = '', pos = null;
    try {
      desc = String(mp.getDescFromId(id) || '');
      cell = String(mp.get(id, 'worldOrCellDesc') || '');
      pos = mp.get(id, 'pos');
    } catch (e) { return null; }
    var out = { desc: desc, cell: cell, pos: pos, why: '', house: '', ruled: null };
    if (id >= 0xff000000 || desc.indexOf(':') < 0) {
      out.why = 'A chest set down in a building is the building\'s, so it is not claimed on its own.';
      return out;
    }
    if (isCreationRoom(cell)) {
      out.why = CREATION_ROOM_CLAIM;
      return out;
    }
    if (cofferOf(desc)) {
      out.why = 'Somebody has claimed this already.';
      return out;
    }
    var crates = [g.__thornswoodTradeShips, g.__thornswoodTradeCarts];
    for (var i = 0; i < crates.length; i++) {
      var isCrate = false;
      try { isCrate = !!(crates[i] && typeof crates[i].isCrate === 'function' && crates[i].isCrate(desc)); } catch (e) { isCrate = false; }
      if (isCrate) {
        out.why = 'This crate is where goods are loaded, so it is nobody\'s storage.';
        return out;
      }
    }
    var fallen = heldPlace(cell, pos);
    if (fallen) {
      out.why = fallen;
      return out;
    }
    out.house = storageHouse(id);
    var ruled = cleared().placeOf(cell) || cleared().groundAt(cell, mp.get(id, 'pos'));
    if (out.house) {
      out.why = holderOf(out.house).by === profileId
        ? 'This belongs to ' + nameOf(out.house) + ', which you hold, so it is yours already.'
        : 'This belongs to ' + nameOf(out.house) + ', which somebody holds, so it is theirs.';
    } else if (ruled) {
      // A camp is claimed at a chest there, and a chest where only a chest is claimed (#9586). One somebody has is theirs.
      if (storageHolder(desc)) { return out; }
      out.ruled = ruled;
      out.why = ruled.rooms.length ? 'This goes with ' + ruled.name + '. ' + cleared().doorLine(ruled.key) : cleared().whyNot(ruled);
    } else if (inDungeon(id, cell)) {
      out.why = 'A chest in a dungeon is open to whoever comes next, so it is nobody\'s storage.';
    } else if (stewardsStorage(desc) && !canClaimStewardsClaim(profileId, stewardsStorage(desc))) {
      out.why = 'Only the steward of this hold claims storage of ' + stewardsClaimIs(stewardsStorage(desc)) + '.';
    }
    return out;
  }

  /*
    THE LINE AT A CHEST. The front plugin sends /storagelook and the id of
    the container under the crosshair on the second look at it, the way it
    asks about a crop and a door, and this writes the answer for that
    person alone:

      ref  the container, by its plugin (#6245), so a line never shows at another
      t    what it is: your storage, somebody's, or why it is nobody's
      x    what the lock key does, in words: 'Claim this as your storage'
           when it would claim it (one is given up on K first, never here),
           or 'Lock your storage' or 'Unlock your storage' for its holder
      v    which of them: 'claim', 'lock' or 'unlock', for /storage

    A container out of reach, or not a container, writes a line with no
    words, which takes it down. The rules stay in storageClaim, which the
    key reaches; this only says whether it would go through.
  */
  var storageLineStamp = 0;

  function storageLine(actorId, profileId, raw) {
    raw = String(raw || '').toLowerCase();
    var refrId = /^[0-9a-f]{1,8}$/.test(raw) ? parseInt(raw, 16) : 0;
    storageLineStamp = Math.max(storageLineStamp + 1, Date.now());
    var line = { at: storageLineStamp, ref: refrId ? containerDesc(refrId) : '', t: '', x: '', v: '' };
    var at = refrId ? storageAt(refrId, profileId) : null;
    var far = at ? distanceTo(actorId, refrId) : -1;
    if (at && far >= 0 && far <= STORAGE_REACH) {
      var held = at.why ? null : storageHolder(at.desc);
      var coffer = cofferOf(at.desc);
      if (coffer) {
        // Only to whoever may turn its lock: a coffer is not said to be one to anybody else.
        if (mayTurnCoffer(coffer, profileId)) {
          line.v = lockedNow(at.desc) ? 'unlock' : 'lock';
          line.t = 'The coffer of ' + coffer.name + (line.v === 'unlock' ? ', locked.' : ', unlocked.');
          line.x = line.v === 'unlock' ? 'Unlock the coffer' : 'Lock the coffer';
        }
      } else if (at.ruled && !at.ruled.rooms.length && (at.why || !at.ruled.rule.chest)) {
        // A camp the rule lets somebody claim, or what it still asks for.
        line.t = at.why;
        if (!at.why) { line.x = 'Claim ' + at.ruled.name; line.v = 'claim'; }
      } else if (at.why) {
        // Only a reason worth reading: an ordinary chest in somebody's house says nothing.
        line.t = '';
      } else if (held && held.by === profileId) {
        var shut = lockedNow(at.desc);
        line.t = 'Your storage, ' + (shut ? 'locked for everyone' : 'unlocked for anybody') +
                 '. It stays yours while you keep opening it.';
        line.x = shut ? 'Unlock your storage' : 'Lock your storage';
        line.v = shut ? 'unlock' : 'lock';
      } else if (held) {
        line.t = lockedNow(at.desc) ? 'Claimed storage, locked.' : 'Claimed storage.';
      } else if (profileId) {
        var mine = stewardsStorage(at.desc) ? [] : ownStorageOf(profileId);
        if (mine.length >= STORAGE_PER_CHARACTER) {
          line.t = 'You hold ' + storage[mine[0]].label + ' already. Give it up on the property page of K to claim this one.';
        } else {
          line.x = 'Claim this as your storage';
          line.v = 'claim';
        }
      }
    }
    try {
      mp.set(actorId, STORAGE_LINE_PROPERTY, line);
    } catch (e) {
      plog('could not write the storage line for', actorId.toString(16) + ':', e);
    }
    return true;
  }

  /* The client half: the line where the front plugin reads it, on its own clock from a new stamp. */
  function storageLineScript() {
    return [
      '(function(){',
      '  try {',
      '    var v = ctx.value;',
      '    if (!v || typeof v !== "object") { return; }',
      '    var was = globalThis.thornswoodStorageLine;',
      '    if (was && was.stamp === v.at) { return; }',
      // The container comes by plugin (#6245); the front plugin compares hex.
      '    var hexOf = ' + clientHexOfDesc() + ';',
      '    globalThis.thornswoodStorageLine = { stamp: v.at, seen: Date.now(),',
      '      hex: hexOf(ctx.sp, v.ref), t: String(v.t || ""), x: String(v.x || ""), v: String(v.v || "") };',
      '  } catch (e) { /* a value the client cannot read leaves no line, and the server line still holds */ }',
      '})();'
    ].join('\n');
  }

  /*
    The lock key at a container: /storage claim <id>. Everything is checked
    again: a container, standing at it, one that may be claimed, nobody's,
    and this character holding none.
  */
  function storageClaim(actorId, profileId, toProfile, raw) {
    raw = String(raw || '').toLowerCase();
    var refrId = /^[0-9a-f]{1,8}$/.test(raw) ? parseInt(raw, 16) : 0;
    var at = refrId ? storageAt(refrId, profileId) : null;
    if (!at) { toProfile(profileId, 'Look at the chest you mean to claim and press the key again.'); return true; }
    var far = distanceTo(actorId, refrId);
    if (far < 0 || far > STORAGE_REACH) {
      toProfile(profileId, 'Stand at the chest you mean to claim.');
      return true;
    }
    if (at.why) { toProfile(profileId, at.why); return true; }
    if (at.ruled && !at.ruled.rule.chest) { return claimPlace(actorId, profileId, toProfile, at.ruled.key); }
    if (!profileId) {
      toProfile(profileId, 'The server cannot tell who you are right now. Give it a moment and try again.');
      return true;
    }
    var held = storageHolder(at.desc);
    if (held) {
      toProfile(profileId, held.by === profileId ? 'This is your storage already.'
                                                 : 'Somebody has claimed this already.');
      return true;
    }
    var loot = g.__thornswoodDungeonLoot;
    if (at.ruled && loot && loot.holdsLoot && loot.holdsLoot(actorId, refrId)) {
      toProfile(profileId, 'This chest still holds what is to be won here. Take that first, and then claim it.');
      return true;
    }
    var mine = stewardsStorage(at.desc) ? [] : ownStorageOf(profileId);
    if (mine.length >= STORAGE_PER_CHARACTER) {
      toProfile(profileId, 'You hold ' + storage[mine[0]].label + ' already, and a character claims one storage ' +
                'of their own. Give it up on the property page of K first.');
      return true;
    }
    var now = Date.now();
    var who = personName(actorId);
    storage[at.desc] = { by: profileId, name: who, at: now, touched: now, cell: at.cell,
                         label: 'Storage in ' + storagePlace(at.cell, at.pos) };
    if (!save()) {
      delete storage[at.desc];
      toProfile(profileId, 'The register could not save your claim, so nothing changed. Ask staff to check it.');
      return true;
    }
    if (at.ruled) { cleared().claimed(at.ruled); }
    // Claimed storage starts locked, for everyone (#9062).
    var locked = turnLock(at.desc, true);
    plog(who, 'claimed', storage[at.desc].label, '(' + at.desc + ')', locked ? 'and locked it' : 'and its lock did not turn');
    toProfile(profileId, 'You claim this as your storage, and what is in it stays as it is. ' +
              (locked ? 'It is locked for everyone now: you unlock it and lock it again with the lock key, ' +
                        'and anybody else has to pick the lock. '
                      : 'Its lock did not turn, so it is not locked. Ask staff to check it. ') +
              'It stays yours while you keep opening it, and goes back after ' + lapseDays() +
              ' days with nobody opening it.');
    redrawPanel(actorId);
    return true;
  }

  /*
    The lock key at your own storage: /storage lock <id> or /storage unlock
    <id> (#9062). Only its holder, standing at it. It turns the server's
    lock, for everybody: unlocked, anybody opens it; locked, anybody else
    has to pick it.
  */
  function storageLock(actorId, profileId, toProfile, on, raw) {
    raw = String(raw || '').toLowerCase();
    var refrId = /^[0-9a-f]{1,8}$/.test(raw) ? parseInt(raw, 16) : 0;
    var desc = refrId ? containerDesc(refrId) : '';
    var held = desc ? storageHolder(desc) : null;
    var coffer = desc ? cofferOf(desc) : null;
    if (coffer && mayTurnCoffer(coffer, profileId)) { return cofferLock(actorId, profileId, toProfile, on, refrId, desc, coffer); }
    if (!held || !profileId || held.by !== profileId) {
      toProfile(profileId, 'Only whoever claimed this storage locks and unlocks it.');
      return true;
    }
    var far = distanceTo(actorId, refrId);
    if (far < 0 || far > STORAGE_REACH) {
      toProfile(profileId, 'Stand at your storage to ' + (on ? 'lock' : 'unlock') + ' it.');
      return true;
    }
    if (lockedNow(desc) === !!on) {
      toProfile(profileId, 'Your storage is already ' + (on ? 'locked' : 'unlocked') + '.');
      return true;
    }
    if (!turnLock(desc, on)) {
      toProfile(profileId, 'The lock of your storage did not turn, so nothing changed. Ask staff to check it.');
      return true;
    }
    held.touched = Date.now();
    save();
    plog(held.name, on ? 'locked' : 'unlocked', held.label, '(' + desc + ')');
    return true;
  }

  /*
    A press on a container, from onActivate: '' to let it open, or the line
    that refuses it. The holder opening claimed storage is what keeps it, the
    way opening a front door keeps a house; a lock on it is the engine's,
    which refuses a press on a locked one before here (#9062). The one
    refusal here is a container standing in a held building, which is its
    holder's whether locked or not (heldBuildingStorage, #9507).
  */
  function storageOpened(actorId, refrId) {
    var desc = containerDesc(refrId);
    // A coffer's own lock is what keeps people out of it, in a held building too.
    if (desc && cofferOf(desc)) { return ''; }
    // A held building's storage is its holder's, whoever claimed the chest before.
    if (!desc || !Object.prototype.hasOwnProperty.call(storage, desc) || storageHouse(refrId)) { return heldBuildingStorage(actorId, refrId); }
    var c = storageHolder(desc);
    if (!c) { return ''; }
    var pid = 0;
    try { pid = Number(mp.get(actorId, 'profileId')) || 0; } catch (e) { pid = 0; }
    if (pid && c.by === pid) {
      c.touched = Date.now();
      save();
    }
    return '';
  }

  /*
    WHAT STANDS IN A HELD BUILDING (#9507). A building's storage needs no
    claim of its own, because what is in a held building is its holder's
    (#6883). Its doors were all that kept others out of it, and a door does
    not hold once somebody is in: the holder left it unlocked, let a guest
    in, or a door the lock missed. Playtest 13: another person opened the
    storage inside a claimed house in Morthal. So a container standing in a
    held building opens for whoever its doors open for when locked, and for
    nobody else: the holder, and whoever holds its key, its deed or the
    master key cut for them, which is how a holder gives somebody the house.
    A guard's way through a jail's doors is no way into its chests, and a
    house left unlocked lets people in, not into its storage. Where the
    container stands now decides (storageHouse), so a chest the holder set
    down inside is covered as well as the world's own.
  */
  function heldBuildingStorage(actorId, refrId) {
    var house = storageHouse(refrId);
    var held = house ? holderOf(house) : null;
    if (!held) { return ''; }
    var pid = 0;
    try { pid = Number(mp.get(actorId, 'profileId')) || 0; } catch (e) { pid = 0; }
    if (pid && held.by === pid) {
      // A camp has no door to go in by, so opening what is there is what keeps it.
      if (cleared().isCamp(house)) { held.touched = Date.now(); save(); }
      return '';
    }
    if (holdsKey(actorId, house) || holdsDeed(actorId, house) || holdsMasterKey(actorId, house)) { return ''; }
    return 'This belongs to ' + nameOf(house) + ', which somebody holds, and only they and whoever has its key open it.';
  }

  /*
    A GROUP'S COFFER (docs/systems/factions.md, "The coffer"; the office block
    keeps which chest it is). It is one of the world's own chests, picked by
    the group's owner: one they claimed as their storage, or one standing in a
    building they hold. From then on it is the group's: it leaves the owner's
    own claims, stays the coffer when the building changes hands (Patrick,
    21 Dec 2026: its chest opens for the new Leader, even in the old Leader's
    building), and its lock is turned by whoever the group lets at its storage.
    Anybody else has to pick the lock, in a held building too, so it can be
    robbed like any other chest.
  */
  function cofferOf(desc) {
    var office = g.__thornswoodOffice;
    return office ? office.cofferAt(desc) : null;
  }
  function mayTurnCoffer(coffer, profileId) { return !!profileId && g.__thornswoodOffice.can(coffer.key, profileId, 'Storage'); }

  function cofferLock(actorId, profileId, toProfile, on, refrId, desc, coffer) {
    var far = distanceTo(actorId, refrId);
    if (far < 0 || far > STORAGE_REACH) { toProfile(profileId, 'Stand at the coffer to ' + (on ? 'lock' : 'unlock') + ' it.'); return true; }
    if (lockedNow(desc) === !!on) { toProfile(profileId, 'The coffer is already ' + (on ? 'locked' : 'unlocked') + '.'); return true; }
    if (!turnLock(desc, on)) { toProfile(profileId, 'The lock did not turn, so nothing changed. Ask staff to check it.'); return true; }
    g.__thornswoodOffice.lockTurned(desc);
    plog(personName(actorId), on ? 'locked' : 'unlocked', 'the coffer of', coffer.name, '(' + desc + ')');
    return true;
  }

  /* Whether this person stands at the container with this plugin form. */
  function standsAt(actorId, desc) {
    var id = idOf(desc), far = id ? distanceTo(actorId, id) : -1;
    return far >= 0 && far <= STORAGE_REACH;
  }

  var NO_CHEST = 'Stand at the chest you want as the coffer.';
  /* The nearest container within reach, as storageAt answers it, or null. */
  function chestNear(actorId, ownerId) {
    var cell = '', near = [], best = null;
    try {
      cell = String(mp.get(actorId, 'worldOrCellDesc') || '');
      var pos = mp.get(actorId, 'pos');
      near = (cell && pos && mp.getNeighborsByPosition(cell, pos)) || [];
    } catch (e) { return null; }
    near.forEach(function (id) {
      var far = distanceTo(actorId, id);
      if (far < 0 || far > STORAGE_REACH || (best && best.far <= far)) { return; }
      var at = storageAt(id, ownerId);
      if (at) { best = { far: far, at: at }; }
    });
    return best && best.at;
  }

  /* The Jarl's hall of this hold, and what it is called: '' for the one hold with none. */
  function hallCellOf(hold) {
    return Object.keys(PALACE_BUILDING).filter(function (b) { return PALACE_BUILDING[b] === hold && BUILDING_NAME[b]; })[0] || '';
  }
  function hallOf(hold) { return BUILDING_NAME[hallCellOf(hold)] || ''; }

  /*
    The nearest chest that may be a court's coffer: one chest a hold, one of
    the Jarl's hall's own (Patrick, U17). Null for a hold the game gives no
    hall, Raven Rock, whose court uses a chest its Jarl holds like any group.
  */
  function courtChestFor(actorId, hold) {
    if (!hallOf(hold)) { return null; }
    var at = chestNear(actorId, 0);
    if (!at) { return { why: NO_CHEST }; }
    if (cofferOf(at.desc)) { return { desc: at.desc, place: '' }; }
    if (!isPalace(at.cell) || PALACE_BUILDING[at.cell] !== hold || /^ff/i.test(at.desc) || at.desc.indexOf(':') < 1) {
      return { why: 'A court\'s coffer is one of the chests that belong to its hall.' };
    }
    if (storageHolder(at.desc)) { return { why: 'Somebody has claimed that chest as their storage.' }; }
    return { desc: at.desc, place: 'a chest in ' + storagePlace(at.cell, at.pos) };
  }

  /* The nearest chest within reach that may be the coffer of a group this profile owns: { desc, place }, or { why }. */
  function chestFor(actorId, ownerId) {
    var at = chestNear(actorId, ownerId);
    if (!at) { return { why: NO_CHEST }; }
    var claimed = storageHolder(at.desc), house = at.house ? holderOf(at.house) : null;
    if (cofferOf(at.desc)) { return { desc: at.desc, place: '' }; }
    var ours = (claimed && claimed.by === ownerId) || (house && house.by === ownerId && !/^ff/i.test(at.desc) && at.desc.indexOf(':') > 0);
    if (!ours || isPublicDungeonSpace(at.cell)) {
      return { why: 'The coffer is a chest the group\'s owner has claimed, or one of the house\'s own chests in a building they hold.' };
    }
    return { desc: at.desc, place: 'a chest in ' + storagePlace(at.cell, at.pos) };
  }

  /* The chest is a coffer now: no longer its owner's own storage, and locked. */
  function cofferTaken(desc) {
    if (storageHolder(desc)) {
      delete storage[desc];
      save();
    }
    if (!turnLock(desc, true)) { plog('the lock of the coffer', desc, 'did not turn'); }
    pushAll();
  }

  /*
    The chest is a coffer no longer, with what is in it left in it. In a held
    building it is the building's again; anywhere else it is the owner's
    storage when they hold none, and nobody's when they do. Its lock was the
    group's, so it goes with it, except on storage, which stays locked.
  */
  function cofferLeft(desc, owner) {
    var id = idOf(desc), cell = '';
    try { cell = id ? String(mp.get(id, 'worldOrCellDesc') || '') : ''; } catch (e) { cell = ''; }
    var kept = false;
    if (cell && owner.pid && !storageHouse(id) && !stewardsStorage(desc) && !ownStorageOf(owner.pid).length) {
      var now = Date.now();
      storage[desc] = { by: owner.pid, name: owner.name, at: now, touched: now, cell: cell, label: 'Storage in ' + storagePlace(cell, containerPos(desc)) };
      kept = save();
      if (!kept) { delete storage[desc]; }
    }
    if (!kept) { turnLock(desc, false); }
    plog('the chest', desc, 'is a coffer no longer', kept ? 'and its owner\'s storage again' : 'and is unlocked');
    pushAll();
  }

  /*
    WHOSE WHAT LIES HERE IS (#9080). Patrick, 13 Dec 2026: "sometimes Items
    are listed wrongly as stolen or not listed as stolen". The engine marks
    an item stolen when it is taken from somebody, and asks the reference
    whose it is (fork MpObjectReference::OwnerOfThis): who the gamemode says,
    else the owner the plugins write on the reference or its room. The
    plugins know nothing of claims, so a held house's own chests were its
    old NPC owner's, and taking from them stole from somebody who is not
    there. This says who it is: the holder of storage claimed at the chest,
    else the holder of the building the reference is in, or of the one its
    room is entered from, or whose porch a chest stands on (WHOSE STORAGE A
    HOUSE'S IS), as the character who holds it (mp.getActorsByProfileId). null is no claim here, and the
    plugins' owner stands. A press on a container or an item asks it, and
    onActivate writes the answer on the reference before anything is taken
    (mp.set(refrId, 'owner', ...)), so the holder takes their own freely and
    anybody else who takes it steals it from them. What a person dropped is
    theirs wherever it lies: the engine asks that before this.

    A group's coffer is 0, nobody's own: its members put in and take out by
    their role, so neither the house's holder nor whoever put a thing in is
    robbed by one of them. Somebody the group does not let at its storage is
    a thief there, and the office block says so (robbed). A place a faction
    holds is 0 the same way: its people take from its chests freely, and
    robbedFaction names the faction when anybody else does (#9586).
  */
  function characterOf(profileId) {
    var actors = [];
    try { actors = mp.getActorsByProfileId(Number(profileId) || 0) || []; } catch (e) { actors = []; }
    return actors.length ? (Number(actors[0]) >>> 0) || null : null;
  }

  function ownerOfPlace(refrId) {
    var desc = containerDesc(refrId);
    if (desc && cofferOf(desc)) { return 0; }
    var held = desc && Object.prototype.hasOwnProperty.call(storage, desc) ? storageHolder(desc) : null;
    if (!held) { held = claimAround(refrId); }
    if (held && held.faction) { return 0; }
    return held ? characterOf(held.by) : null;
  }
  /* The claim on the building this reference goes with, or null. */
  function claimAround(refrId) {
    var cell = '';
    try { cell = String(mp.get(refrId, 'worldOrCellDesc') || ''); } catch (e) { cell = ''; }
    var at = storageAt(refrId, 0), house = heldAround(cell) || (at && at.house);
    return house ? holderOf(house) : null;
  }
  /* The faction somebody robs who takes from this chest: the one that holds the place, for anybody outside it, or ''. */
  function robbedFaction(refrId, profileId) {
    var desc = containerDesc(refrId);
    if (!storageAt(refrId, 0) || cofferOf(desc) || storageHolder(desc)) { return ''; }
    var held = claimAround(refrId);
    return held && held.faction && !factionMember(profileId, held.faction) ? factionName(held.faction, profileId) : '';
  }

  /*
    GIVING A CLAIM UP (#7471): Give it up on the property page of K, which
    asks twice and sends /giveup property <building>, /giveup farm or
    /giveup storage <container>. Only what this character holds is theirs
    to give up, wherever they stand.

    A building given up ends the way an eviction ends it: its deed, master
    key and mold stop working for it, its doors unlock, what is inside
    stays, and rent owed on it stays owed (#3950). A farm is the farming
    block's own claim. Storage given up unlocks and opens for anybody again,
    with what is in it left in it.
  */
  function giveUpCmd(parts, actorId, profileId, toProfile) {
    var what = String((parts && parts[1]) || '').toLowerCase();
    var rest = (parts && parts.length > 2) ? parts.slice(2).join(' ') : '';
    if (!profileId) {
      toProfile(profileId, 'The server cannot tell who you are right now. Give it a moment and try again.');
      return true;
    }
    var said = '';
    if (what === 'property') { said = endBuilding(rest, profileId).line; }
    else if (what === 'storage') { said = endStorage(rest, profileId).line; }
    else if (what === 'farm') { said = endFarm(profileId).line; }
    else { said = 'Give it up on the card of what you hold, on the property page of K.'; }
    toProfile(profileId, said);
    redrawPanel(actorId);
    return true;
  }

  /*
    The three endings, each for one profile's own claim: { ended, line }.
    The staff command reaches the same ones (unclaimFor), so a claim ended
    by staff ends the same way as one given up.
  */
  function endBuilding(building, profileId, byStaff) {
    building = String(building || '');
    var held = building ? holderOf(building) : null;
    if (!held || held.by !== profileId) {
      return { ended: false, line: 'You do not hold ' + (building ? nameOf(building) : 'that') + ', so there is nothing to give up.' };
    }
    var debts = Object.prototype.hasOwnProperty.call(arrears, building) ? JSON.stringify(arrears[building]) : null;
    keepOwed(building, held, Date.now());
    delete claims[building];
    if (!save()) {
      claims[building] = held;
      if (debts === null) { delete arrears[building]; } else { arrears[building] = JSON.parse(debts); }
      return { ended: false, line: 'The register could not be written, so ' + nameOf(building) + ' is still held. Ask staff to check it.' };
    }
    claimEnded(building);
    pushAll();
    plog(held.name, byStaff ? 'had their claim on' : 'gave up', nameOf(building), byStaff ? 'ended by staff' : '');
    return { ended: true, name: placeOf(building),
             line: (byStaff ? 'Staff ended your claim on ' : 'You give up ') + placeOf(building) +
                   (cleared().isCamp(building) ? '. Nobody holds it now, and what fought there comes back. '
                     : '. Nobody holds it now, so its doors are unlocked and its deed, master key and mold no longer work for it. ') +
                   'What is inside stays inside' + (held.rent ? ', and rent you owed on it stays owed.' : '.') };
  }

  function endStorage(desc, profileId, byStaff) {
    desc = String(desc || '');
    var c = desc ? storageHolder(desc) : null;
    if (!c || c.by !== profileId) {
      return { ended: false, line: 'That is not your storage, so there is nothing to give up.' };
    }
    delete storage[desc];
    if (!save()) {
      storage[desc] = c;
      return { ended: false, line: 'The register could not be written, so ' + c.label + ' is still yours. Ask staff to check it.' };
    }
    turnLock(desc, false);
    plog(c.name, byStaff ? 'had their storage ended by staff:' : 'gave up', c.label, '(' + desc + ')');
    return { ended: true, name: c.label,
             line: (byStaff ? 'Staff ended your claim on ' : 'You give up ') + c.label +
                   '. Anybody can open it now, and what is in it stays in it.' };
  }

  function endFarm(profileId, byStaff) {
    var F = g.__thornswoodFarming;
    if (!F || typeof F.giveUp !== 'function') {
      return { ended: false, line: 'Farming is not running on this server right now. Tell staff with /helpme.' };
    }
    var r = F.giveUp(profileId);
    if (!r.had) { return { ended: false, line: 'You hold no farm, so there is nothing to give up.' }; }
    if (!r.saved) { return { ended: false, line: 'The farm claims could not be written, so your farm is still yours. Ask staff to check it.' }; }
    return { ended: true, name: 'a farm',
             line: (byStaff ? 'Staff ended your claim on your farm.' : 'You give up your farm.') +
                   ' The ground is anybody\'s to claim now, and what is growing on it stays in the ground.' };
  }

  /*
    What a profile holds, and staff ending it (#7471): the staff block's
    /unclaim. kind '' lists it; property, farm, storage or all ends that
    part, each the way giving it up ends it, and says so to them when they
    are in the world. The staff block checks the staff roles, the proof
    and the pass, and writes the staff log.
  */
  function unclaimFor(profileId, kind) {
    var pid = Number(profileId) || 0;
    var held = [];
    var buildings = [];
    for (var b in claims) {
      if (!Object.prototype.hasOwnProperty.call(claims, b)) { continue; }
      var h = holderOf(b);
      if (h && h.by === pid) { buildings.push(b); held.push(placeOf(b)); }
    }
    var F = g.__thornswoodFarming;
    var farm = (F && typeof F.farmOf === 'function') ? F.farmOf(pid) : null;
    if (farm) { held.push('a farm'); }
    var stores = storageHeldBy(pid);
    for (var s = 0; s < stores.length; s++) { held.push(storage[stores[s]].label); }
    kind = String(kind || '').toLowerCase();
    var out = { held: held, ended: [], failed: [] };
    if (!kind) { return out; }
    var tell = function (r) {
      if (r.ended) {
        out.ended.push(r.name);
        var them = onlineActorOf(pid);
        var t = g.__thornswoodToProfile;
        if (them && typeof t === 'function') {
          try { t(pid, r.line); } catch (e) { plog('could not tell profile ' + pid + ' that staff ended ' + r.name + ': ' + e); }
        }
      } else { out.failed.push(r.line); }
    };
    if (kind === 'property' || kind === 'all') {
      for (var i = 0; i < buildings.length; i++) { tell(endBuilding(buildings[i], pid, true)); }
    }
    if ((kind === 'farm' || kind === 'all') && farm) { tell(endFarm(pid, true)); }
    if (kind === 'storage' || kind === 'all') {
      for (var j = 0; j < stores.length; j++) { tell(endStorage(stores[j], pid, true)); }
    }
    var them2 = onlineActorOf(pid);
    if (them2) { redrawPanel(them2); }
    return out;
  }

  /*
    The city takes a house back.

    THE ONLY THING A STEWARD CAN DO THAT NOBODY ELSE IN THE WORLD CAN (staff
    can too, at any building, and every time is in the staff log: #2551,
    settleAs), and it ends a CLAIM and nothing else. It does not touch what is in the house, because the
    alternative is a server that deletes people's possessions on somebody's
    say so, and the next holder inherits the containers as they stand. It does
    not take back a key either: nothing in the engine can change which key a
    door wants, so an evicted tenant who kept theirs can still walk in at
    night, and the city's only answer is to deal with them like a person. That
    is the squatter story Patrick asked for, and it falls out of the constraint
    rather than being written.
  */
  function evict(actorId, profileId, toProfile, cmd, parts) {
    // A steward, or staff at any door (#2551, settleAs).
    if (!isSteward(profileId) && !isStaffHere(profileId)) {
      toProfile(profileId, 'Only a steward ends a claim.');
      return true;
    }
    var building = here(actorId);
    if(parts&&parts[1]) {
      // One picked from the list on the Steward's Places page, or from staff's Claims page. settleAs asks staff for their proof.
      if(!settledByName(profileId,parts[1])){
        toProfile(profileId,'Only its hold\'s Steward or staff may end that claim.');return true;
      }
      building=parts[1];
    }
    if (!building) {
      toProfile(profileId, OFFICE_AT_DOOR);
      return true;
    }
    var how = settleAs(profileId, building, cmd);
    if (!how.as) {
      toProfile(profileId, how.why);
      return true;
    }
    var held = holderOf(building);
    if (!held) {
      toProfile(profileId, 'Nobody holds ' + nameOf(building) + '.');
      return true;
    }
    var was = held.name;
    // An eviction ends the claim and not the debt (#3950): what they owe stays theirs.
    keepOwed(building, held, Date.now());
    delete claims[building];
    save();
    claimEnded(building);
    pushAll();
    tellLost(building, held, profileId, how.as);
    if (how.as === 'staff') {
      staffRecord('evict', actorId, profileId, building, held, settleWhere(building));
      toProfile(profileId, 'As staff, you end ' + was + '\'s claim on ' + nameOf(building) +
                '. What is inside is untouched, and any key they hold still works. It is in the staff log.');
    } else {
      plog('a steward ended', was + '\'s claim on', nameOf(building));
      toProfile(profileId, 'You end ' + was + '\'s claim on ' + nameOf(building) +
                '. What is inside is untouched, and any key they hold still works.');
    }
    redrawPanel(actorId);
    return true;
  }

  /*
    WHAT PEOPLE HAD IN A CITY THAT FELL (#10494). Patrick, 27 Dec 2026, on
    what becomes of homes and shops in fallen Falkreath: "all property and
    styoage is lost and a notification to any that has that is sent to speak
    with staff to reclaim and than it lissts of the itmes that were in said
    stroages, and they get their free property and storage claims back".

    The world events block calls eventTakes when an event that takes homes is
    on: spec is { event, run, name, inside(cell, pos) }. Every building,
    storage and farm somebody holds on its ground ends there and then, so
    they can claim elsewhere at once, and what lay in their chests goes on
    the lost book, a part of this register:

      lostBook.falls  the run of each event that has taken already, so a run
                      takes once, however often the server starts in it
      lostBook.seq    the number of the last row
      lostBook.rows   one row for each thing lost: { n, event, name, at, by,
                      who, kind, id, label, claim, chests, told, given,
                      returned }. claim is the claim as it was; chests is
                      [{ desc, name, items: [{ name, count }], entries }],
                      entries being the stacks as the engine keeps them.
                      unread is on a row with a chest that could not be read:
                      that chest is left as it is, and the notice says so.

    NOTHING IS LOST TO A STOP HALFWAY. The rows, the ended claims and the run
    go to disk in one write, before a chest is touched: a stop before it has
    taken nothing, and the next start takes. After it each chest is emptied
    and marked with its row's number (LOST_MARK) in one turn of the event
    loop, and the engine saves a chest and its marks together. So a chest
    that comes back from a stop with an older mark than its row still holds
    what the row says was taken, and is emptied then (finishTaking); one with
    the row's mark, or a later one, was emptied and saved, and what is in it
    now was put there since. A new process that reads the mark back writes
    the chest down as done, and nothing looks at it for that row again.

    STAFF GIVE IT BACK from the Claims page: the things go to their holder's
    pack through owe, whether or not they are in the world, in the same write
    that marks the row given, so they are given once. The place goes back as
    the claim it was, so its deed and keys fit again, once the city is free
    and nobody else holds it.

    A CHARACTER DEAD FOR GOOD leaves what they had by the same book (see WHAT
    A CHARACTER DEAD FOR GOOD LEAVES), with their rows under the event 'death'
    and lostBook.dead saying whose has been seen to.

    A group's coffer is the group's, not its owner's, so it stays where it is
    behind its own lock. Furniture somebody set down stays in the building,
    as it does when any claim ends, and is theirs again with the building.
  */
  var LOST_MARK = 'thornswoodLostMark';
  try { mp.makeProperty(LOST_MARK, { isVisibleByOwner: false, isVisibleByNeighbors: false, updateOwner: '', updateNeighbor: '' }); }
  catch (e) { /* made by an earlier load. harmless. */ }

  function loadLost() {
    var raw = registerRead.doc && registerRead.doc.lost, out = { seq: 0, falls: {}, dead: {}, rows: [] };
    if (!raw || typeof raw !== 'object' || !Array.isArray(raw.rows)) { return out; }
    out.seq = Number.isSafeInteger(raw.seq) && raw.seq > 0 ? raw.seq : 0;
    Object.keys(raw.falls || {}).forEach(function (k) {
      if (/^[a-z0-9-]{1,32}$/.test(k) && /^[0-9a-f]{16}$/.test(String(raw.falls[k]))) { out.falls[k] = String(raw.falls[k]); }
    });
    Object.keys(raw.dead || {}).forEach(function (k) {
      if (/^[1-9][0-9]{0,15}$/.test(k) && raw.dead[k] && Number(raw.dead[k].at) > 0) { out.dead[k] = raw.dead[k]; }
    });
    raw.rows.forEach(function (r) {
      if (!r || !Number.isSafeInteger(r.n) || r.n < 1 || !(Number(r.by) > 0) || ['property', 'storage', 'farm', 'pack'].indexOf(r.kind) < 0 || !Array.isArray(r.chests)) {
        plog('a row of what a fallen city took would not read and is left out:', r && r.n);
        return;
      }
      out.seq = Math.max(out.seq, r.n);
      out.rows.push(r);
    });
    if (out.rows.length) { plog('read', out.rows.length, 'row(s) of what people had in a fallen city'); }
    return out;
  }

  /* What lies in a container, as the engine keeps it, or null when it could not be read. */
  function lyingIn(id) {
    try {
      var inv = mp.get(id, 'inventory');
      return ((inv && inv.entries) || []).filter(function (e) { return e && Number(e.count) > 0; }).map(function (e) { return JSON.parse(JSON.stringify(e)); });
    } catch (e) { plog('could not read what lies in', containerDesc(id) + ':', e); return null; }
  }
  /*
    Every container standing in a room, wherever in it. The engine answers
    for the grid squares round one spot, so each square something was found
    in is asked in turn until none is new. Null when the room has no door
    to start from.
  */
  function containersIn(cell) {
    var start = insideOf(cell) || doorsStand().stands[cell], ask = [start], squares = {}, seen = {}, out = [];
    if (!start) { return null; }
    while (ask.length) {
      var at = ask.pop(), square = Math.floor(at[0] / 4096) + ',' + Math.floor(at[1] / 4096);
      if (squares[square]) { continue; }
      squares[square] = true;
      (mp.getNeighborsByPosition(cell, at) || []).forEach(function (id) {
        if (!id || seen[id]) { return; }
        seen[id] = true;
        if (String(mp.get(id, 'worldOrCellDesc') || '') !== cell) { return; }
        var pos = mp.get(id, 'pos');
        if (pos) { ask.push(pos); }
        if (kindIsContainer(String(mp.get(id, 'baseDesc') || ''))) { out.push(id); }
      });
    }
    return out;
  }
  /*
    Every container that goes with a held building (storageHouse): in it, in
    the rooms reached only from it and in its yard; and whether every one of
    those rooms could be looked through.
  */
  function chestsOf(building) {
    var out = [], whole = true, rooms = [building].concat(roomsBehind(building));
    rooms.forEach(function (room) {
      var there = containersIn(room);
      if (there) { out = out.concat(there); } else { whole = false; }
    });
    var yards = doorsStand().street;
    Object.keys(yards).forEach(function (world) {
      yards[world].forEach(function (door) {
        if (rooms.indexOf(door.b) < 0) { return; }
        (mp.getNeighborsByPosition(world, door.pos) || []).forEach(function (id) {
          if (id && out.indexOf(id) < 0 && kindIsContainer(String(mp.get(id, 'baseDesc') || '')) && storageHouse(id) === building) { out.push(id); }
        });
      });
    });
    return { there: out, whole: whole };
  }
  function lostChest(id, name) {
    var entries = lyingIn(id);
    if (!entries) { return { unread: true }; }
    if (!entries.length) { return null; }
    return { desc: containerDesc(id), name: name, entries: entries,
             items: entries.map(function (e) { return { name: itemName(e), count: Number(e.count) }; }) };
  }
  /* What somebody holds on this ground now: { kind, id, claim, label } each. A lapsed claim is no claim. */
  function heldInside(inside) {
    var out = [], farm = g.__thornswoodFarming;
    Object.keys(claims).forEach(function (b) {
      var c = inside(b, null) ? holderOf(b) : null;
      if (c) { out.push({ kind: 'property', id: b, claim: c, label: placeOf(b) }); }
    });
    Object.keys(storage).forEach(function (d) {
      var s = storageHolder(d);
      if (s && inside(s.cell, containerPos(d))) { out.push({ kind: 'storage', id: d, claim: s, label: s.label }); }
    });
    ((farm && farm.farms) ? farm.farms() : []).forEach(function (f) {
      if (inside(f.cell, [f.x, f.y, 0])) { out.push({ kind: 'farm', id: String(f.pid), claim: { by: f.pid, name: f.name, cell: f.cell, x: f.x, y: f.y }, label: 'a farm' }); }
    });
    return out;
  }

  function eventTakes(spec) {
    if (lostBook.falls[spec.event] === spec.run) { return { ok: true, taken: 0 }; }
    var before = { claims: claims, storage: storage, arrears: arrears, lostBook: lostBook }, now = Date.now();
    var held = heldInside(spec.inside), rows = [];
    var draft = JSON.parse(JSON.stringify(before));
    held.forEach(function (h) {
      var chests = [], unread = false;
      if (h.kind === 'property') {
        var found = { there: [], whole: false };
        try { found = chestsOf(h.id); } catch (e) { plog('could not look for the chests in', nameOf(h.id) + ':', e); }
        unread = !found.whole;
        found.there.forEach(function (id) {
          var desc = containerDesc(id);
          // A chest somebody claimed there is a row of its own, and a coffer is its group's.
          if (cofferOf(desc) || storageHolder(desc)) { return; }
          chests.push(lostChest(id, baseItemName(idOf(String(mp.get(id, 'baseDesc') || ''))) || 'Chest'));
        });
      } else if (h.kind === 'storage') { chests.push(lostChest(idOf(h.id), h.label)); }
      unread = unread || chests.some(function (c) { return c && c.unread; });
      rows.push({ n: ++draft.lostBook.seq, event: spec.event, name: spec.name, at: now, by: Number(h.claim.by), who: String(h.claim.name || 'somebody'),
                  kind: h.kind, id: h.id, label: h.label, claim: JSON.parse(JSON.stringify(h.claim)), unread: unread,
                  chests: chests.filter(function (c) { return c && !c.unread; }) });
    });
    draft.lostBook.rows = draft.lostBook.rows.concat(rows);
    draft.lostBook.falls[spec.event] = spec.run;
    claims = draft.claims; storage = draft.storage; arrears = draft.arrears; lostBook = draft.lostBook;
    rows.forEach(function (r) {
      // What the holder owed, counted up to now and no further, stays theirs (#3950).
      if (r.kind === 'property') { keepOwed(r.id, claims[r.id], now); delete claims[r.id]; }
      if (r.kind === 'storage') { delete storage[r.id]; }
    });
    if (!save(true)) {
      claims = before.claims; storage = before.storage; arrears = before.arrears; lostBook = before.lostBook;
      plog(spec.name + ': the register could not be written, so nobody lost anything');
      return { ok: false, taken: 0 };
    }
    rows.forEach(function (r) {
      if (r.kind === 'property') { claimEnded(r.id); }
      if (r.kind === 'storage') { turnLock(r.id, false); }
    });
    plog(spec.name + ':', rows.length, 'claim(s) ended and', rows.reduce(function (n, r) { return n + r.chests.length; }, 0), 'chest(s) taken');
    finishTaking();
    pushAll();
    rows.forEach(function (r) { redrawPanel(onlineActorOf(r.by)); });
    return { ok: true, taken: rows.length };
  }

  /*
    The rest of a taking, after its write: the chests emptied, the farms let
    go and each holder told. At once, and again as the gamemode starts, for
    whatever a stop left undone.
  */
  function finishTaking() {
    var farming = g.__thornswoodFarming, character = g.__thornswoodCharacter, changed = false, tell = {};
    // What this process emptied itself, over a gamemode reload too: its mark is not known to be on disk yet.
    var mine = globalThis.__thornswoodLostEmptied = globalThis.__thornswoodLostEmptied || {};
    lostBook.rows.forEach(function (r) {
      r.chests.forEach(function (c) {
        if (c.done) { return; }
        var id = idOf(c.desc);
        try {
          if (!id) { return; }
          if (Number(mp.get(id, LOST_MARK) || 0) >= r.n) {
            if (!mine[r.n + ' ' + c.desc]) { c.done = true; changed = true; }
            return;
          }
          mp.set(id, 'inventory', { entries: [] });
          mp.set(id, LOST_MARK, r.n);
          mine[r.n + ' ' + c.desc] = true;
        } catch (e) { plog('could not empty the chest', c.desc, 'of row', r.n + ':', e); }
      });
      if (r.kind === 'farm' && !r.ended) {
        var f = farming && farming.farmOf ? farming.farmOf(r.by) : null, here = f && f.cell === r.claim.cell && f.pos[0] === r.claim.x && f.pos[1] === r.claim.y;
        if (farming && (!here || farming.giveUp(r.by).saved)) { r.ended = true; changed = true; }
      }
      if (!r.told && r.kind !== 'pack') { (tell[r.by + ' ' + r.event + ' ' + r.at] = tell[r.by + ' ' + r.event + ' ' + r.at] || []).push(r); }
    });
    Object.keys(tell).forEach(function (key) {
      var rows = tell[key], notice = lostNotice(rows);
      if (!character || !character.leaveNotice || !character.leaveNotice(rows[0].by, notice)) { plog('no notice could be left for profile', rows[0].by, 'of what', rows[0].name, 'took'); return; }
      rows.forEach(function (r) { r.told = true; });
      changed = true;
    });
    if (changed && !save(true)) { plog('the register could not keep who was told of what a fallen city took, so they are told again at the next start'); }
  }
  function lostThings(chests) {
    return chests.map(function (c) { return c.name + ': ' + c.items.map(function (i) { return i.count + ' ' + i.name; }).join(', ') + '.'; });
  }
  function lostNotice(rows) {
    var lists = rows.reduce(function (out, r) { return out.concat(lostThings(r.chests)); }, []);
    return { id: 'lost-' + rows[0].n, at: rows[0].at, title: rows[0].name + ' has fallen',
      text: 'What you held there is lost: ' + rows.map(function (r) { return r.label; }).join('; ') + '. Speak with staff to get it back. You are free to claim somewhere else.' +
        (lists.length ? '\n\nWhat was in your storage there:\n' + lists.join('\n') : rows.some(function (r) { return r.unread; }) ? '' : '\n\nNothing was in your storage there.') +
        rows.filter(function (r) { return r.unread; }).map(function (r) { return '\n\nNot every chest in ' + r.label + ' could be read, and one that could not was left as it was. Tell staff, who can look.'; }).join('') };
  }

  /*
    WHAT A CHARACTER DEAD FOR GOOD LEAVES (#10494). Patrick, 27 Dec 2026, C on
    q-10494-falk-8-belongings: "The pack stays where they fell, and the house
    is free at once, with everything in it for whoever comes first." Every
    character dead for good, wherever and however.

    The Soul Cairn block (soul-cairn.ts) calls these from its tick, before it
    takes anybody there: deathTakes for each dead profile, deathReturns for
    one an admin brought back. lostBook.dead[profile] is { at, n, ref, cell,
    pos, packed } once their claims have ended: ref is the knapsack their pack
    goes into, and packed is said when it is in it.

    Their buildings, storage and farm end in the write that puts them on the
    book, chests and all left as they are. A faction's base is the faction's
    and stays, and passes to its next Leader. The pack goes into a knapsack
    standing where they fell, open to anybody: the engine sets both packs in
    one call and saves them together, and DEAD_MARK goes on the character in
    the same turn, so a start after a stop knows from the character itself
    whether the pack has left it.

    Brought back, they get what is still in the knapsack, and each claim that
    nobody else has made since. One given back after dropping out of an event
    gets the claims alone (deathPackStays).
  */
  var DEAD_MARK = 'thornswoodDeadLeft', KNAPSACK = '7bba7e:Thornswood-Content.esp';
  try { mp.makeProperty(DEAD_MARK, { isVisibleByOwner: false, isVisibleByNeighbors: false, updateOwner: '', updateNeighbor: '' }); }
  catch (e) { /* made by an earlier load. harmless. */ }

  function characterOf(pid) {
    try { return (mp.getActorsByProfileId(pid) || [])[0] || 0; }
    catch (e) { plog('could not find the character of profile', pid + ':', e); return 0; }
  }
  /*
    The rule began on a server that had dead characters already: whoever was
    dead before it keeps what they have. Once, and only from a list that has
    been read.
  */
  function deadBefore(pids) {
    if (steps.deadLeave) { return true; }
    steps.deadLeave = Date.now();
    pids.forEach(function (pid) { lostBook.dead[pid] = { at: steps.deadLeave, packed: true, before: true }; });
    if (save(true)) { return true; }
    delete steps.deadLeave;
    lostBook.dead = {};
    return false;
  }
  function deathTakes(pid, where) {
    pid = Number(pid);
    if (!lostBook.dead[pid] && !deathClaims(pid, where)) { return false; }
    return lostBook.dead[pid].packed === true || deathPack(pid);
  }
  function deathClaims(pid, where) {
    var actor = characterOf(pid), now = Date.now(), before = { claims: claims, storage: storage, arrears: arrears, lostBook: lostBook };
    if (!actor || !where) { return false; }
    var who = personName(actor), rows = [];
    var held = heldInside(function () { return true; }).filter(function (h) { return Number(h.claim.by) === pid && !h.claim.faction; });
    var draft = JSON.parse(JSON.stringify(before));
    held.forEach(function (h) {
      rows.push({ n: ++draft.lostBook.seq, event: 'death', name: '', at: now, by: pid, who: who, kind: h.kind, id: h.id, label: h.label,
                  claim: JSON.parse(JSON.stringify(h.claim)), chests: [], told: true });
    });
    draft.lostBook.rows = draft.lostBook.rows.concat(rows);
    draft.lostBook.dead[pid] = { at: now, n: ++draft.lostBook.seq, cell: where.desc, pos: where.pos.slice(), ref: 0, packed: false };
    claims = draft.claims; storage = draft.storage; arrears = draft.arrears; lostBook = draft.lostBook;
    rows.forEach(function (r) {
      if (r.kind === 'property') { keepOwed(r.id, claims[r.id], now); delete claims[r.id]; }
      if (r.kind === 'storage') { delete storage[r.id]; }
    });
    if (!save(true)) {
      claims = before.claims; storage = before.storage; arrears = before.arrears; lostBook = before.lostBook;
      return false;
    }
    rows.forEach(function (r) {
      if (r.kind === 'property') { claimEnded(r.id); }
      if (r.kind === 'storage') { turnLock(r.id, false); }
    });
    plog(who, 'is dead for good:', rows.length, 'claim(s) are free');
    finishTaking();
    pushAll();
    return true;
  }
  function deathPack(pid) {
    var d = lostBook.dead[pid], actor = characterOf(pid), entries, base, before;
    if (!actor) { return false; }
    try {
      if (Number(mp.get(actor, DEAD_MARK) || 0) >= d.n) { return packLeft(pid, d); }
      entries = lyingIn(actor);
      if (!entries) { return false; }
      if (!entries.length) { return packLeft(pid, d); }
      if (!refStands(d.ref, KNAPSACK, d.cell)) {
        base = placedBase(KNAPSACK);
        if (!base) { plog('the knapsack for what the dead carry is not in the load order'); return false; }
        before = d.ref;
        d.ref = mp.place(base) >>> 0;
        mp.set(d.ref, 'locationalData', { cellOrWorldDesc: d.cell, pos: d.pos.slice(), rot: [0, 0, 0] });
        // The knapsack is on the book before anything is in it.
        if (!save(true)) { refCall('Delete', d.ref, []); d.ref = before; return false; }
      }
      entries.forEach(function (e) { delete e.worn; delete e.wornLeft; });
      if (mp.setInventoriesTogether(actor, { entries: [] }, d.ref, { entries: entries }) !== true) { return false; }
      mp.set(actor, DEAD_MARK, d.n);
    } catch (e) { plog('what profile', pid, 'carried could not be left where they fell:', e); return false; }
    lostBook.rows.push({ n: d.n, event: 'death', name: '', at: d.at, by: pid, who: personName(actor), kind: 'pack', id: String(pid), label: 'What they carried',
      claim: { cell: d.cell }, told: true, chests: [{ desc: '', name: 'Knapsack', done: true, items: entries.map(function (e) { return { name: itemName(e), count: Number(e.count) }; }) }] });
    plog('what profile', pid, 'carried lies where they fell, in', d.ref.toString(16));
    return packLeft(pid, d);
  }
  function packLeft(pid, d) {
    d.packed = true;
    if (save(true)) { return true; }
    d.packed = false;
    lostBook.rows = lostBook.rows.filter(function (r) { return r.n !== d.n; });
    return false;
  }
  function deathReturns(pid) {
    pid = Number(pid);
    var d = lostBook.dead[pid], actor = characterOf(pid), me = { pid: 0, name: 'the undone death' }, left, mine;
    if (!d) { return true; }
    if (!actor) { return false; }
    if (!d.before && !d.stays && refStands(d.ref, KNAPSACK, d.cell)) {
      try {
        left = lyingIn(d.ref); mine = lyingIn(actor);
        if (!left || !mine) { return false; }
        if (left.length && mp.setInventoriesTogether(d.ref, { entries: [] }, actor, { entries: mine.concat(left) }) !== true) { return false; }
        refCall('Delete', d.ref, []);
      } catch (e) { plog('what profile', pid, 'left could not be given back:', e); return false; }
    }
    var back = [], gone = [];
    delete lostBook.dead[pid];
    if (!save(true)) { lostBook.dead[pid] = d; return false; }
    lostBook.rows.forEach(function (r) {
      if (r.event !== 'death' || r.by !== pid || r.returned || r.kind === 'pack' || r.at < d.at) { return; }
      (staffReturnLost(String(r.n), me).ok ? back : gone).push(r.label);
    });
    plog('profile', pid, 'is no longer dead for good:', back.length, 'claim(s) given back,', gone.length, 'somebody else\'s now');
    if (gone.length) { tellPid(pid, 'Somebody else holds this now: ' + gone.join('; ') + '.'); }
    return true;
  }
  /*
    Given back after they dropped out (event-crash-prayer.ts, #9581): what
    they carried lies where they fell, for whoever finds it. Only their claims
    come back.
  */
  function deathPackStays(pid) {
    var d = lostBook.dead[pid];
    if (!d) { return; }
    d.stays = true;
    if (!save(true)) { delete d.stays; }
  }
  function deadSettled(pid) { var d = lostBook.dead[pid]; return !!d && d.packed === true; }
  function deadOnBook() { return Object.keys(lostBook.dead).map(function (pid) { return { pid: Number(pid), at: lostBook.dead[pid].at }; }); }

  /* For staff: everything a fallen city took or the dead left, newest first. */
  function staffLost() {
    return lostBook.rows.map(function (r) {
      var things = r.chests.reduce(function (n, c) { return n + c.items.reduce(function (m, i) { return m + i.count; }, 0); }, 0);
      return { id: String(r.n), name: r.label, kind: r.kind, by: r.who, pid: r.by, from: r.name, died: r.event === 'death', hold: (r.kind === 'property' ? holdOfBuilding(r.id) : holdOfBuilding(r.claim.cell)) || '',
               at: r.at, things: things, unread: r.unread === true, given: r.given || null, returned: r.returned || null };
    }).reverse();
  }
  function lostRow(id) { return lostBook.rows.filter(function (r) { return String(r.n) === String(id); })[0] || null; }
  function lostItems(id) { var r = lostRow(id); return r ? r.chests.map(function (c) { return { name: c.name, items: c.items }; }) : []; }
  /* The things go to whoever lost them, once: owed into their pack in the write that says so. */
  function staffGiveLost(id, me) {
    var r = lostRow(id), key = r && String(r.by), had = r && owing[key] ? owing[key].slice() : null;
    if (!r) { return { ok: false, said: 'That is not on the list now.' }; }
    if (r.event === 'death') { return { ok: false, said: 'It lies where they fell, for whoever finds it.' }; }
    if (r.given) { return { ok: false, said: 'Those were given back already, by ' + r.given.name + '.' }; }
    var all = r.chests.reduce(function (out, c) { return out.concat(c.entries || []); }, []);
    if (!all.length) { return { ok: false, said: 'Nothing was in it.' }; }
    var line = 'Staff gave you back what was in ' + r.label + '. It is in your pack.';
    // Every stack or none: one that owe will not take leaves the row as it was.
    var owed = all.every(function (e, i) { return owe(r.by, e, i ? '' : line); });
    var chests = r.chests;
    if (owed) {
      // They are in the register's owing now, and the list keeps the words.
      r.given = { at: Date.now(), by: me.pid, name: me.name };
      r.chests = chests.map(function (c) { var kept = Object.assign({}, c); delete kept.entries; return kept; });
    }
    if (!owed || !save(true)) {
      if (had) { owing[key] = had; } else { delete owing[key]; }
      delete r.given;
      r.chests = chests;
      return { ok: false, said: owed ? NOT_SAVED : 'Something in it could not be given back, so nothing was. Check the server log.' };
    }
    return { ok: true, said: 'It goes into ' + r.who + '\'s pack' + (onlineActorOf(r.by) ? ' now.' : ' when they are next in the world.'), who: r.by, whoName: r.who, note: 'what was in ' + r.label };
  }
  function farmBack(r, me, now) {
    var farm = g.__thornswoodFarming, why = farm && farm.restore ? farm.restore(r.by, r.who, r.claim) : 'Farming is not running on this server.';
    if (why) { return { ok: false, said: why }; }
    r.returned = { at: now, by: me.pid, name: me.name };
    if (!save(true)) { delete r.returned; plog('the farm of profile', r.by, 'went back, and the register could not say so'); }
    tellPid(r.by, 'Your farm is yours again.');
    return { ok: true, said: 'The farm is ' + r.who + '\'s again.', who: r.by, whoName: r.who, note: 'the farm' };
  }
  /* The place goes back as the claim it was: its deed and keys fit again. */
  function staffReturnLost(id, me) {
    var r = lostRow(id), now = Date.now(), c, taken;
    if (!r) { return { ok: false, said: 'That is not on the list now.' }; }
    if (r.returned) { return { ok: false, said: 'It was given back already, by ' + r.returned.name + '.' }; }
    if (r.kind === 'pack' || lostBook.dead[r.by]) { return { ok: false, said: 'Their character is dead for good. An admin undoes that, and what nobody has claimed since goes back with it.' }; }
    var shut = heldPlace(r.kind === 'property' ? r.id : r.claim.cell, r.kind === 'storage' ? containerPos(r.id) : r.kind === 'farm' ? [r.claim.x, r.claim.y, 0] : null);
    if (shut) { return { ok: false, said: shut }; }
    if (r.kind === 'farm') { return farmBack(r, me, now); }
    var home = r.kind === 'storage' ? storageHouse(idOf(r.id)) : '';
    // A chest in the yard of a house somebody holds is that house's (#9586), as one inside it is.
    taken = r.kind === 'property' ? holderOf(r.id) : storageHolder(r.id) || (home ? holderOf(home) : null) || holderOf(r.claim.cell);
    if (taken) { return { ok: false, said: taken.name + ' holds it now.' }; }
    if (r.kind === 'storage' && storageHeldBy(r.by).length >= STORAGE_PER_CHARACTER) { return { ok: false, said: r.who + ' has storage already.' }; }
    c = Object.assign({}, JSON.parse(JSON.stringify(r.claim)), { touched: now });
    if (r.kind === 'property') {
      // Staff gave it, so it is not the one property they claim themselves. An undone death leaves it as it was.
      if (me.pid) { c.granted = { by: me.pid, name: me.name, at: now }; }
      c.upkeep = { until: now + UPKEEP_WEEK_MS };
      if (c.rent) { c.rent.owed = 0; c.rent.since = now; }
      claims[r.id] = c;
    } else { storage[r.id] = c; }
    r.returned = { at: now, by: me.pid, name: me.name };
    if (!save(true)) {
      if (r.kind === 'property') { delete claims[r.id]; } else { delete storage[r.id]; }
      delete r.returned;
      return { ok: false, said: NOT_SAVED };
    }
    if (r.kind === 'property') { hallMoved(r.id); } else { turnLock(r.id, true); }
    pushAll();
    tellPid(r.by, 'You have back ' + r.label + '.' + (r.kind === 'property' ? ' Your deed and keys to it work again.' : ''));
    return { ok: true, said: r.label + ' is ' + r.who + '\'s again.', who: r.by, whoName: r.who, note: r.label };
  }

  /*
    WHAT STAFF SEE AND CHANGE ON THE CLAIMS, DOORS AND BOARDS PAGES (Staff,
    People and World in the Esc menu). staff-people.ts asks for these: it
    checks who is asking and writes the staff log. Each change answers
    { ok, said }, and tells whoever holds the claim.
  */
  function insideOf(building) {
    var doors = doorsOf(building);
    for (var i = 0; i < doors.length; i++) {
      try {
        var id = idOf(doors[i]);
        if (id && String(mp.get(id, 'worldOrCellDesc') || '') === building) { return mp.get(id, 'pos'); }
      } catch (e) { plog('could not read where the door', doors[i], 'stands:', e); }
    }
    return null;
  }
  function boxItems(id) {
    var inv = mp.get(id, 'inventory');
    return ((inv && inv.entries) || []).filter(function (e) { return e && e.count > 0; }).map(function (e) {
      var row = { name: String(e.name || '') || itemName(e) || 'something', count: Number(e.count) || 0 };
      if (e.worn || e.wornLeft) { row.worn = true; }
      return row;
    }).sort(function (a, b) { return a.name.localeCompare(b.name); });
  }
  /* The building a press names, for its hold's Steward or for staff, or null when it is neither's to settle. */
  function settledByName(profileId, id) {
    var known = [BUILDING_NAME, claims, arrears].some(function (list) { return Object.prototype.hasOwnProperty.call(list, id); });
    if (!known) { return null; }
    return !notStewardHere(profileId, id) ? 'steward' : isStaffHere(profileId) ? 'staff' : null;
  }
  /* Where staff who go to it stand: in front of its street door, or just inside when they ask for that. */
  function staffPlace(building, within) {
    var look = g.__thornswoodLookups, inside = null, doors = doorsOf(building);
    if (!look || !look.doorAt) { return null; }
    for (var i = 0; i < doors.length; i++) {
      var at = look.doorAt(doors[i]);
      if (!at || at.none) { continue; }
      if ((at.desc === building) === !!within) { return at; }
      inside = inside || at;
    }
    return inside;
  }
  function staffChests(building) {
    var at = insideOf(building), near = [], out = [];
    if (!at) { return null; }
    near = mp.getNeighborsByPosition(building, at) || [];
    near.forEach(function (id) {
      if (!id) { return; }
      var base = String(mp.get(id, 'baseDesc') || '');
      if (String(mp.get(id, 'worldOrCellDesc') || '') !== building || !kindIsContainer(base)) { return; }
      out.push({ name: baseItemName(idOf(base)) || 'Chest', items: boxItems(id) });
    });
    return out;
  }
  function staffClaimRow(building) {
    var c = holderOf(building);
    if (!c) { return null; }
    var hold = holdOfBuilding(building);
    return { id: building, name: nameOf(building), hold: hold || '', where: HOLD_TOWN[hold] || '', by: factionHolder(c, 'staff'), pid: Number(c.by) || 0,
             at: c.at, seen: c.touched, lapses: lapsesAt(c), locked: buildingLocked(building), granted: c.granted ? c.granted.name : '' };
  }
  function staffClaims() {
    return Object.keys(claims).map(staffClaimRow).filter(Boolean)
      .sort(function (a, b) { return a.name.localeCompare(b.name) || a.id.localeCompare(b.id); });
  }
  /* The one picked: who carries a key to it now, its farm and its furniture. */
  function staffClaimMore(building) {
    var c = holderOf(building);
    if (!c) { return null; }
    var all = [], keys = [], f = g.__thornswoodFurniture, farm = g.__thornswoodFarming, pieces = null;
    try { all = mp.get(0, 'onlinePlayers') || []; } catch (e) { all = []; }
    all.forEach(function (a) { if (holdsKey(a, building) || holdsMasterKey(a, building)) { keys.push(personName(a)); } });
    try { pieces = f && f.buildingView ? f.buildingView(building) : null; } catch (e) { plog('could not read the furniture of', building, e); }
    return { id: building, keys: keys, furniture: pieces, plots: farm && farm.plotsAround && c.ground && c.ground.cell ? farm.plotsAround(c.ground.cell, c.ground.pos).length : 0 };
  }
  function tidyName(words) { return String(words || '').replace(/[\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim(); }
  function badName(name) {
    return !name ? 'Type the new name.' : name.length > NAME_CHARS ? 'A name is up to ' + NAME_CHARS + ' characters.' : '';
  }
  function tellPid(pid, line) { if (onlineActorOf(pid) && g.__thornswoodToProfile) { g.__thornswoodToProfile(pid, line); redrawPanel(onlineActorOf(pid)); } }
  var NOT_SAVED = 'The register could not be written, so nothing changed. Check the server log.';
  function staffRename(building, words) {
    var held = holderOf(building), name = tidyName(words), was = nameOf(building), had = givenNames[building], bad = badName(name);
    if (!held) { return { ok: false, said: 'Nobody holds that now.' }; }
    if (bad) { return { ok: false, said: bad }; }
    if (name === shippedName(building)) { delete givenNames[building]; } else { givenNames[building] = name; }
    if (!save()) { if (had) { givenNames[building] = had; } else { delete givenNames[building]; } return { ok: false, said: NOT_SAVED }; }
    pushAll();
    tellPid(held.by, 'Staff renamed ' + was + ' to ' + name + '. Its deed and keys still work.');
    return { ok: true, said: was + ' is now ' + name + '.', who: held.by, whoName: held.name, note: was + ' to ' + name };
  }
  function staffDays(building, days) {
    var held = holderOf(building), n = Number(days);
    if (!held) { return { ok: false, said: 'Nobody holds that now.' }; }
    if (!Number.isSafeInteger(n) || n < 1 || n > 365) { return { ok: false, said: 'Days are a whole number from 1 to 365.' }; }
    if (!lapsesAt(held)) { return { ok: false, said: 'Claims do not lapse on this server.' }; }
    var had = held.stays;
    held.stays = lapsesAt(held) + n * 86400000;
    if (!save()) { if (had) { held.stays = had; } else { delete held.stays; } return { ok: false, said: NOT_SAVED }; }
    tellPid(held.by, 'Staff added ' + n + (n === 1 ? ' day' : ' days') + ' to your claim on ' + nameOf(building) + '.');
    return { ok: true, said: n + (n === 1 ? ' day' : ' days') + ' added to ' + nameOf(building) + '.', who: held.by, whoName: held.name,
             note: n + (n === 1 ? ' day' : ' days') + ' added to ' + settleWhere(building) };
  }
  /* New locks: no key, mold or master key cut before fits, and its holder has the new master key. */
  function staffLocks(building) {
    var held = holderOf(building);
    if (!held) { return { ok: false, said: 'Nobody holds that now.' }; }
    var cut = lockCuts[building], mold = held.mold, master = held.master;
    lockCuts[building] = (cut || 0) + 1;
    delete held.mold; delete held.master;
    if (!save()) {
      if (cut) { lockCuts[building] = cut; } else { delete lockCuts[building]; }
      if (mold) { held.mold = mold; }
      if (master) { held.master = master; }
      return { ok: false, said: NOT_SAVED };
    }
    pushAll();
    var them = onlineActorOf(held.by), no = them ? issueMaster(them, building, held) : 0;
    tellPid(held.by, 'Staff changed the locks on ' + nameOf(building) + '. No key cut before fits. ' + (no ? masterHandedLine(building) : ''));
    return { ok: true, said: 'The locks on ' + nameOf(building) + ' are changed. ' + held.name +
             (no ? ' has the new master key.' : ' is handed the new master key at its door.'),
             who: held.by, whoName: held.name, note: settleWhere(building) };
  }
  /*
    Who a place went to, as the holder it was taken from knows them: the name
    of a friend, and a stranger's never (#7476). A handover is not a way to
    learn somebody's name (#10846).
  */
  function nameToHolder(pid, them) {
    var soc = g.__thornswoodSocial, reader = onlineActorOf(pid);
    return reader && soc && soc.nameInLine ? soc.nameInLine(reader, them, false) : 'a stranger';
  }
  /* The claim goes to somebody else in the world, with a new deed. What the last holder owed stays theirs. */
  function staffAssign(building, pid, by, byName) {
    var held = holderOf(building), them = onlineActorOf(pid);
    if (!held) { return { ok: false, said: 'Nobody holds that now.' }; }
    if (!them) { return { ok: false, said: 'Pick somebody in the world: the deed goes in their pack.' }; }
    if (held.by === pid) { return { ok: false, said: held.name + ' holds it already.' }; }
    if (isStewardsClaim(building)) { return { ok: false, said: 'Only the steward of the hold holds ' + stewardsClaimIs(building) + '.' }; }
    var name = personName(them);
    if (!handOver(building, pid, name, { by: by, name: byName }, true)) { return { ok: false, said: NOT_SAVED }; }
    var handed = giveDeed(them, building), no = handed ? issueMaster(them, building, claims[building]) : 0;
    tellPid(held.by, 'Staff gave your claim on ' + nameOf(building) + ' to ' + nameToHolder(held.by, them) + '.' + (held.rent ? ' Rent you owed on it stays owed.' : ''));
    tellPid(pid, 'Staff gave you ' + nameOf(building) + '. ' + (handed ? 'The deed is in your pack. ' : 'The deed could not be handed over: tell staff. ') +
            (no ? masterHandedLine(building) : ''));
    return { ok: true, said: nameOf(building) + ' is ' + name + '\'s now.' + (handed ? '' : ' The deed could not be put in their pack.'),
             who: pid, whoName: name, note: settleWhere(building) + ', from ' + held.name };
  }
  function staffUnclaim(kind, id, why) {
    var c = kind === 'storage' ? storageHolder(id) : kind === 'property' ? holderOf(id) : null, pid = kind === 'farm' ? Number(id) : c ? c.by : 0;
    var farm = g.__thornswoodFarming, name = c ? c.name : farm && farm.holderName ? farm.holderName(pid) : '';
    var r = !pid ? { ended: false, line: 'Nobody holds that now.' }
      : kind === 'storage' ? endStorage(id, pid, true) : kind === 'property' ? endBuilding(id, pid, true) : endFarm(pid, true);
    if (r.ended) { tellPid(pid, r.line + (why ? ' Reason: ' + why : '')); }
    return { ok: r.ended, said: r.ended ? name + '\'s claim on ' + r.name + ' has ended.' : r.line, who: pid, whoName: name, note: r.name };
  }
  function staffStorage() {
    return Object.keys(storage).map(function (d) {
      var c = storageHolder(d);
      if (!c) { return null; }
      var count = -1;
      try { count = boxItems(idOf(d)).reduce(function (n, x) { return n + x.count; }, 0); } catch (e) { plog('could not count the storage', d, e); }
      return { id: d, name: c.label, where: storagePlace(c.cell, containerPos(d)), hold: holdOfBuilding(c.cell) || '', by: c.name, pid: c.by, items: count, seen: c.touched, at: c.at };
    }).filter(Boolean).sort(function (a, b) { return a.where.localeCompare(b.where) || a.id.localeCompare(b.id); });
  }
  function staffStorageRename(desc, words) {
    var c = storageHolder(desc), name = tidyName(words), bad = badName(name);
    if (!c) { return { ok: false, said: 'Nobody holds that now.' }; }
    if (bad) { return { ok: false, said: bad }; }
    var was = c.label;
    c.label = name;
    if (!save()) { c.label = was; return { ok: false, said: NOT_SAVED }; }
    tellPid(c.by, 'Staff renamed your storage ' + was + ' to ' + name + '.');
    return { ok: true, said: was + ' is now ' + name + '.', who: c.by, whoName: c.name, note: was + ' to ' + name };
  }
  function staffStorageAssign(desc, pid) {
    var c = storageHolder(desc), them = onlineActorOf(pid);
    if (!c) { return { ok: false, said: 'Nobody holds that now.' }; }
    if (!them) { return { ok: false, said: 'Pick somebody in the world.' }; }
    var stewards = stewardsStorage(desc);
    if (stewards) {
      if (!canClaimStewardsClaim(pid, stewards)) { return { ok: false, said: 'Only the steward of the hold holds storage of ' + stewardsClaimIs(stewards) + '.' }; }
    } else if (ownStorageOf(pid).length >= STORAGE_PER_CHARACTER) { return { ok: false, said: personName(them) + ' has storage already.' }; }
    var now = Date.now(), name = personName(them);
    storage[desc] = { by: pid, name: name, at: now, touched: now, cell: c.cell, label: c.label };
    if (!save()) { storage[desc] = c; return { ok: false, said: NOT_SAVED }; }
    tellPid(c.by, 'Staff gave your storage ' + c.label + ' to ' + nameToHolder(c.by, them) + '.');
    tellPid(pid, 'Staff gave you the storage ' + c.label + ', ' + storagePlace(c.cell, containerPos(desc)) + '.');
    return { ok: true, said: c.label + ' is ' + name + '\'s now.', who: pid, whoName: name, note: c.label + ', from ' + c.name };
  }
  /* Every building with a holder or a debt, for Doors and rent. */
  function staffRents(viewer) {
    rentDue();
    var ids = Object.keys(claims).concat(Object.keys(arrears)).filter(function (b, i, all) { return all.indexOf(b) === i; });
    return ids.map(function (b) {
      var c = holderOf(b), hold = holdOfBuilding(b), owing = rentOwing(b, true, viewer);
      if (!c && !owing.length) { return null; }
      var r = c && c.rent;
      return { id: b, name: nameOf(b), hold: hold || '', where: HOLD_TOWN[hold] || '', by: c ? c.name : '', pid: c ? c.by : 0, mine: !!c && ownRent(viewer, c.by),
               rent: r ? r.amount : 0, due: r ? r.since + (r.everyDays || 7) * 86400000 : 0, owing: owing };
    }).filter(Boolean).sort(function (a, b) { return a.name.localeCompare(b.name) || a.id.localeCompare(b.id); });
  }
  function staffForgive(building, pid, viewer) {
    if (ownRent(viewer, pid)) return { ok: false, said: 'Somebody else must forgive your rent.' };
    var row = rentOwing(building).filter(function (x) { return x.pid === pid; })[0], held = holderOf(building);
    if (!row) { return { ok: false, said: 'They owe nothing there now.' }; }
    var debts = Object.prototype.hasOwnProperty.call(arrears, building) ? JSON.stringify(arrears[building]) : null, owed = held && held.rent ? held.rent.owed : 0;
    arrearsPay(building, pid, row.owed);
    if (held && held.by === pid && held.rent) { held.rent.owed = 0; }
    if (!save()) {
      if (debts === null) { delete arrears[building]; } else { arrears[building] = JSON.parse(debts); }
      if (held && held.rent) { held.rent.owed = owed; }
      return { ok: false, said: NOT_SAVED };
    }
    tellPid(pid, 'Staff forgave the ' + row.owed + ' gold of rent you owed on ' + nameOf(building) + '.');
    return { ok: true, said: row.name + '\'s ' + row.owed + ' gold on ' + nameOf(building) + ' is forgiven.', who: pid, whoName: row.name,
             note: row.owed + ' gold on ' + settleWhere(building) };
  }
  function staffBoards() {
    return LEDGER_HOLDS.filter(function (h) { return Object.prototype.hasOwnProperty.call(boards, h); }).map(function (h) {
      return { hold: h, where: boards[h].where || h, near: storagePlace(boards[h].cell, boards[h].pos), moved: Number(boards[h].placed) || 0, posts: staffWall(h).length };
    });
  }
  /* Where a reader of the board stands, facing it. */
  function staffBoardPlace(hold) {
    var b = Object.prototype.hasOwnProperty.call(boards, hold) ? boards[hold] : null, face = b ? boardFacing(hold) : 0, turn = face * Math.PI / 180;
    return b && b.cell && b.pos ? { desc: b.cell, pos: [b.pos[0] - Math.sin(turn) * 120, b.pos[1] - Math.cos(turn) * 120, b.pos[2]], rot: [0, 0, face] } : null;
  }
  /* Everything up on one board, newest first. A letter stays sealed, as it does on the wall. */
  function staffWall(hold) {
    return (notices[hold] || []).map(function (n, i) {
      if (n.down || (n.office && Number(n.expiresAt) > 0 && Number(n.expiresAt) <= Date.now())) { return null; }
      return { n: i + 1, at: Number(n.at) || 0, name: n.name || 'somebody', pid: Number(n.by) || 0,
               kind: n.parcel ? 'Parcel' : n.letter ? 'Letter' : n.haul ? 'Haul' : n.wanted ? 'Wanted' : n.job ? 'Job' : 'Notice',
               title: String(n.title || ''), text: n.letter ? sealed(n) : n.haul ? haulText(n) : String(n.text || ''),
               pays: n.job ? Math.floor(Number(n.wanted && n.bounty != null ? n.bounty : n.pay)) || 0 : 0,
               taken: n.taken ? n.takenName || 'somebody' : '' };
    }).filter(Boolean).reverse();
  }
  function staffTakedown(hold, number, at, actorId, pid, toProfile) {
    var n = (notices[hold] || [])[number - 1];
    if (!n || n.down || Number(n.at) !== at) { return { ok: false, said: 'That post is down already.' }; }
    if (n.parcel && parcelBusy(hold, number - 1, n)) { return { ok: false, said: 'That parcel is on its way into somebody\'s pack. Wait a moment.' }; }
    var title = n.letter ? 'a letter' : String(n.title || haulText(n));
    guardTakedown(hold, number - 1, n, actorId, pid, toProfile);
    return { ok: !!n.down, said: n.down ? title + ' is down.' : 'It is still up. The line in the chat says why.', who: Number(n.by) || 0, whoName: n.name || 'somebody',
             note: title + ', ' + (HOLD_TOWN[hold] || hold) };
  }

  /*
    THE OFFICE PAGE ON K (#1638).

    Patrick, 4 Oct: no commands for things people do, and a Jarl and a
    steward are people in the world (offices.md: "A steward is not staff").
    So the offices' powers are buttons on a page of the K panel, for anybody
    who holds an office: name and remove a hold's Court, Steward and Guards
    (the Jarl), evict and set or clear the rent at the door the steward just
    opened, and move their hold's board to where they stand. Each button
    sends the server's own line (/office, /evict, /rent, /board move), and
    every rule is checked again when it arrives. This only says what is
    true, so the page can draw it. A steward no longer marks a container as a hold's box: the drop box
    on the board is the only one (#2298, Patrick, 15 Oct).

    THE OFFICES ARE THE DISCORD ROLES (#2551), read through officesOfProfile:
    nobody takes an office or picks a hold here. The Jarl of a hold sees, for
    each of its three offices, who holds it (by a character of theirs in the
    world, or by profile when none is) with Remove, and the people in the
    world who do not, with Name. Somebody whose Jarl role another account
    holds too sees why they do not act as Jarl.

    "Just opened" is the same minute the lines have always used (here):
    the door is read when the panel is written, and K
    asks for that the moment it opens.

    THE STATE IS HANDED IN, NEVER READ. This is called from the character
    block's writeState, and that block's stateOf writes a character it has
    not seen through writeState, so reading it from here would ask for
    itself. Nothing on the page comes from the character since #2551, so s
    is not read at all.

    STAFF SEE IT TOO (#2551, Patrick, 17 Oct): staff end claims and set rent
    at any building, so for staff the page carries the door card at every
    door, with door.staff true where they act as staff and not as a steward
    of its hold. The boards stay a steward's.

    Null for anybody who holds no office and is not staff, and then the page
    is not drawn.
  */
  var OFFICE_PEOPLE_MAX = 40;

  /*
    Who holds one office of one hold, for the Jarl's page: one row an
    account whose role gives it, by the character that holds it (#2551),
    named when it is in the world and by the name it had when it took the
    office when not; an account none of whose characters holds it yet is
    shown by a character of it in the world, or its first profile, with
    chosen false.
  */
  function officeHolders(office, hold, names) {
    var fn = g['__thornswoodOfficeHolders'];
    var rows = [];
    try { rows = (typeof fn === 'function') ? (fn(office, hold) || []) : []; } catch (e) { rows = []; }
    var out = [];
    for (var i = 0; i < rows.length; i++) {
      var ps = Array.isArray(rows[i] && rows[i].profiles) ? rows[i].profiles.map(Number) : [];
      if (!ps.length) { continue; }
      var rec = officeHeldBy(office, hold, String(rows[i].account));
      if (rec && ps.indexOf(rec.pid) !== -1) {
        out.push({ pid: rec.pid, name: Object.prototype.hasOwnProperty.call(names, rec.pid) ? names[rec.pid] : '',
                   was: rec.name, chosen: true, profiles: ps });
        continue;
      }
      var shown = ps[0], name = '';
      for (var j = 0; j < ps.length; j++) {
        if (Object.prototype.hasOwnProperty.call(names, ps[j])) { shown = ps[j]; name = names[ps[j]]; break; }
      }
      out.push({ pid: shown, name: name, was: '', chosen: false, profiles: ps });
    }
    return out;
  }

  /* The place somebody stands in and the way they look, for turning a board before it is set down. */
  function standsNow(actorId) {
    try {
      var turn = mp.get(actorId, 'angle');
      return { near: storagePlace(mp.get(actorId, 'worldOrCellDesc'), mp.get(actorId, 'pos')), facing: Math.round(Number(turn && turn[2]) || 0) };
    } catch (e) { plog('could not read where somebody stands:', e); return { near: '', facing: 0 }; }
  }
  function officeBuildings(actorId,holds,viewer) {
    var current=here(actorId), seen={}, rows=[];
    rentDue();
    Object.keys(BUILDING_NAME).concat(Object.keys(claims),Object.keys(arrears)).forEach(function(id){
      if(seen[id])return;
      seen[id]=true;
      if (siteOf(id)!==id) return;
      var hold=holdOfBuilding(id), c=holderOf(id);
      if (holds.indexOf(hold)<0) return;
      if (nobodysPlace(id) && !c) return;
      rows.push({id:id,name:nameOf(id),hold:hold,where:HOLD_TOWN[hold]||hold||'',current:id===current,
        by:c?c.name:null,profile:c?Number(c.by)||0:0,rent:c&&c.rent?{amount:Number(c.rent.amount)||0,every:Number(c.rent.everyDays)||7,owed:Number(c.rent.owed)||0,
          due:(Number(c.rent.since)||Number(c.at)||0)+(Number(c.rent.everyDays)||7)*86400000}:null,
        mine:!!c && ownRent(viewer,c.by),owing:rentOwing(id,true,viewer),free:!c&&mayGive(viewer,id),give:mayGive(viewer,id),take:mayTake(viewer,id),near:!c&&mayTake(viewer,id)&&atItsDoor(actorId,id),own:!!c&&c.by===viewer,stewards:isStewardsClaim(id),kind:isPalace(id)?'palace':jailOfBuilding(id)?'jail':HOLDS_OWN.test(placeIs(id))?placeIs(id).split(':')[0].replace(/^(entrance|hold)$/,'gate'):'building'});
    });
    // The hold's market stalls with them: the Steward gives those too (Patrick, 17 Dec).
    var market=g.__thornswoodStalls;
    if(market&&typeof market.ofHold==='function')holds.forEach(function(hold){market.ofHold(hold).forEach(function(st){
      var owed=st.by&&st.rent&&st.due<=Date.now()?st.rent:0;
      rows.push({id:st.id,name:st.place,hold:hold,where:HOLD_TOWN[hold]||hold,current:false,by:st.by,profile:st.profile,rent:st.rent?{amount:st.rent,every:7,owed:owed,due:st.due}:null,
        owing:owed?[{pid:st.profile,name:st.by,owed:owed,holds:true}]:[],free:!st.by,give:!st.by,kind:'stall'});
    });});
    rows.sort(function(a,b){return Number(b.current)-Number(a.current)||a.name.localeCompare(b.name)||a.id.localeCompare(b.id);});
    return rows;
  }

  function officeView(actorId, profileId) {
    var pid = Number(profileId) || 0;
    if (!pid || !actorId) { return null; }
    var o = officesOfProfile(pid);
    var clash = jarlClashOf(pid);
    var keeps = stewardHoldsOf(pid);
    var toHold = officesToHold(pid);
    // Staff, who hold no office, see the page for the door card (#2551, settleAs).
    var staff = isStaffHere(pid), policy=g.__thornswoodStaffPermissions;
    var permitted=function(key,tier){return policy?policy.allows(pid,key,tier||'staff'):staff;};
    var anyStaff=staff||!!(policy&&policy.canStaff(pid));
    if (!o.jarl.length && !o.court.length && !keeps.length && !o.guard.length && !clash.length && !toHold.length &&
        !anyStaff) {
      return null;
    }

    // Who is in the world, by profile, named the way a guest is named.
    var names = {};
    var actors = {};
    var order = [];
    var online = [];
    try { online = mp.get(0, 'onlinePlayers') || []; } catch (e3) { online = []; }
    for (var i = 0; i < online.length; i++) {
      var op = profileOf(online[i]);
      var nm = '';
      try {
        var ap = mp.get(online[i], 'appearance');
        if (ap && ap.name) { nm = String(ap.name); }
      } catch (e4) { nm = ''; }
      if (!op || !nm || Object.prototype.hasOwnProperty.call(names, op)) { continue; }
      names[op] = nm;
      actors[op] = online[i];
      order.push(op);
    }
    var beside = function (op) { return op !== pid && besideThem(actorId, actors[op]); };
    var byName = function (a, b) {
      return a.name < b.name ? -1 : (a.name > b.name ? 1 : a.pid - b.pid);
    };
    var where = function (h) { return { hold: h, where: HOLD_TOWN[h], seat: seatTitle(h) }; };

    var view = { jarls: o.jarl.map(where), clash: clash.map(where), courtOf: o.court.map(where),
                 stewardOf: o.steward.map(where),
                 guardOf: o.guard.map(function (h) { return { hold: h, where: HOLD_TOWN[h], seat: seatTitle(h), jail: JAIL_NAME[h] || null }; }),
                 // The offices this character's account holds that another of
                 // its characters, or none yet, holds (#2551): Hold it here.
                 toHold: toHold.map(function (t) {
                   return { office: t.office, hold: t.hold, where: HOLD_TOWN[t.hold], role: officeRole(t.office, t.hold),
                            by: t.by ? t.by.name : null };
                 }),
                 // The people pages under Staff this person may open (staff-people.ts).
                 pages: anyStaff && g.__thornswoodStaffPeople ? g.__thornswoodStaffPeople.pagesFor(pid) : [],
                 steward: keeps.length > 0, staff: anyStaff, door: null, boards: [],
                 buildings: keeps.length?officeBuildings(actorId,keeps,pid):[],
                 // The trade ships' ports and routes (#2700), for staff while the ships are on.
                 ships: permitted('world') && !!(g.__thornswoodTradeShips && g.__thornswoodTradeShips.command),
                 // The trade carts' stops and roads (#3158), for staff while the carts are on.
                 carts: permitted('world') && !!(g.__thornswoodTradeCarts && g.__thornswoodTradeCarts.command) };
    var guardHolds=o.guard.concat(o.jarl).filter(function(h,i,all){return all.indexOf(h)===i;});
    if(guardHolds.length)view.jails=guardHolds.map(function(h){
      var canLock=o.guard.includes(h),keys=Object.keys(JAIL_DOOR).filter(function(d){return JAIL_DOOR[d]===h&&gateOf(d)===d;});
      var people=online.filter(function(id){try{return jailOfBuilding(mp.get(id,'worldOrCellDesc'))===h&&!isGuard(profileOf(id),h);}catch(e){plog('could not locate jail occupant:',e);return false;}}).map(function(id){return personName(id);});
      return {hold:h,where:JAIL_NAME[h]||h,canLock:canLock,people:people,cells:keys.map(function(d,i){var id=idOf(d),distance=id?distanceTo(actorId,id):-1;var shut=cellShut(d);
        return {id:id?(id>>>0).toString(16):'',name:'Cell '+(i+1),locked:shut,by:shut&&law.cellBy[d]?law.cellBy[d].name:'',in:shut?inCell(d):[],
          metres:distance<0?-1:Math.round(distance/70),canLock:canLock&&distance>=0&&distance<=1050};})};
    });
    var boxHolds=LEDGER_HOLDS.filter(function(h){return boxOfficer(h,pid);});
    if(boxHolds.length)view.courtBoxes=boxHolds.map(function(h){
      var data=boxView(actorId,pid,h,'',isStewardOf(pid,h));
      var court=o.court.includes(h)||isStewardOf(pid,h),rent=0;
      if(court){dropboxOf(h).items.forEach(function(row){if(row.kind==='stall-rent')rent+=Number(row.count)||0;else if(Array.isArray(row.rent))rent+=row.rent.reduce(function(sum,r){return sum+(Number(r.amount)||0);},0);});}
      return {hold:h,where:data.where,rows:data.rows,records:data.records||null,fares:data.fareGroups||[],rent:court?rent:null,gold:court?data.allGold:null};
    });
    // Where the world is, for staff only (#513): the world stage block's staff card.
    var worldStageApi = g['__thornswoodWorldStage'];
    try { view.world = (permitted('world') && worldStageApi && worldStageApi.staffView) ? worldStageApi.staffView(pid) : null; }
    catch (eWorld) { view.world = null; }
    if (!view.steward && !anyStaff) { return view; }
    // The company's terms, for staff only (#512, #2695): the company terms block's card.
    var companyApi = g['__thornswoodCompany'];
    try { view.company = (permitted('rules') && companyApi && companyApi.staffView) ? companyApi.staffView(pid) : null; }
    catch (eCompany) { view.company = null; }
    // Who is down, for staff only (#6409): the staff down block's card.
    var downApi = g['__thornswoodStaffDown'];
    try { view.down = ((permitted('progression')||permitted('rules')) && downApi && downApi.staffView) ? downApi.staffView(pid) : null; }
    catch (eDown) { view.down = null; }

    var building = (view.steward||staff)?here(actorId):null;
    if (building) {
      var held = holderOf(building);
      if (held && held.rent) { rentDue(); }
      // The building's hold (#2551): the page offers Evict and the rent to a
      // steward of it, and to staff at any building, saying they act as
      // staff there; it says whose it is to anybody else.
      var bhold = holdOfBuilding(building);
      var ours = !!bhold && keeps.indexOf(bhold) !== -1;
      var doorMemory=mp.get(actorId,DOOR_PROPERTY)||{};
      view.door = { id:building,openedAt:Number(doorMemory.at)||0,openedAge:Math.max(0,Date.now()-Number(doorMemory.at)),name: nameOf(building), by: held ? held.name : null,
                    hold: bhold, where: bhold ? (HOLD_TOWN[bhold] || bhold) : null, seat: seatTitle(bhold),
                    ours: ours, staff: staff && !ours,
                    rent: ((ours || staff) && held && held.rent) ? { amount: Number(held.rent.amount) || 0,
                                                  every: Number(held.rent.everyDays) || 7,
                                                  owed: Number(held.rent.owed) || 0 } : null,
                    // Who owes rent here, the holder and anybody before them (#3893),
                    // Only officers see debts. Another account handles their own rent (#4866).
                    owing: (ours || staff) ? rentOwing(building, false, pid) : [],
                    mine: !!(ours || staff) && !!held && ownRent(pid, held.by) };
      // Who near them a free building may be granted to (#6894), not the
      // steward themselves: a steward's own property is their own claim.
      if (!held && mayGive(pid, building) && (ours || staff)) {
        view.door.grant = order.filter(beside)
          .map(function (op) { return { pid: op, name: names[op] }; }).sort(byName).slice(0, OFFICE_PEOPLE_MAX);
      }
    }
    // The boards are a steward's own hold's; staff are no steward.
    if (!view.steward) { return view; }
    // The boards of the holds this person keeps, and no other (#2551).
    for (var h = 0; h < LEDGER_HOLDS.length; h++) {
      var bh = LEDGER_HOLDS[h];
      if (!Object.prototype.hasOwnProperty.call(boards, bh) || keeps.indexOf(bh) === -1) { continue; }
      view.boards.push({ hold: bh, where: (boards[bh] && boards[bh].where) || bh, near: storagePlace(boards[bh].cell, boards[bh].pos), facing: Math.round(boardFacing(bh)),
                         moved: Number(boards[bh].placed) || 0, movedBy: String(boards[bh].placedBy || ''),
                         fees: BOARD_FEE_KINDS.map(function (kind) { return { kind: kind, amount: boardFeeNow(bh, kind) }; }) });
    }
    view.stand = standsNow(actorId);
    // Who near them a place may be given to (#6894), not the steward themselves.
    view.grant = order.filter(beside).map(function (op) { return { pid: op, name: names[op] }; }).sort(byName).slice(0, OFFICE_PEOPLE_MAX);
    return view;
  }

  /*
    WHAT A DELETED CHARACTER HELD, LET GO (#2351, Patrick's A of 16 October:
    "Delete-Person.ps1 writes a list, and the gamemode releases those entries
    at its next start"). Asked once, as this block loads and before
    rolesRead, through __thornswoodRelease (the release of deleted
    characters, before the farming block), with `who` answering whether a
    profile id is on the list. rolesRead would end an office whose role the
    account no longer holds, and say the character's name and profile in the
    log as it did; let go first, there is nothing of theirs left to say.
    Every register this block keeps is walked, and each entry goes the way its
    own rule already sends it when the person is simply gone:

      claims      a building they held is free, as a steward's evict leaves
                  it; a master key record cut for them on somebody else's
                  claim is dropped (it already opens nothing, liveMaster)
      arrears     rent they still owed on a place they no longer held goes,
                  as a debt does when the person who owed it is gone (#3893)
      offices     law.held: the office their character held is let go, so the
                  account's role, if it is still held, is chosen again
      cells       their name comes off the cells they locked, and they are no
                  longer listed as held in one; the lock stays as it is
      the boards  a post of theirs comes down, keeping its number, with its
                  name and words taken off; a job, letter or haul of somebody
                  else's that they had taken goes back on the board untaken,
                  as a job handed back does; gold owed to them stops being
                  held for them; what a parcel of theirs held goes into the
                  drop box with no name on it (#4560), unless it is going
                  into somebody's pack, which then lands as it would
      drop box    what they put in stays in the box with their name off it, so
                  the hold's officers may take it; the box's record keeps every
                  line with their name off it
      beds        a night they were let sleep, and every guest of a building
                  they held, ends
      owing       gold or goods owed into their pack and not yet in it
                  (#4258) go, and so does what they had in a city that fell
                  (#10494)
      the word    the holders' word (#2680, wordBook): a word to them goes,
                  sent or not, as there is nobody to tell; a word whose pick
                  or presented deed they were among keeps its count and
                  times for its holder, with their profile out of it and its
                  looks cleared, since a look is not kept by whose it was and
                  theirs is their race and sex (#4786)

    THE BOOKS STAY BALANCED BECAUSE NO COIN MOVES. Not a hold's ledger
    (funds), not the box, not a pack. A release only changes who a coin is
    held for: gold a post held for them (a letter's 15, a job's reward, a
    haul's pay, gold owed to them) stays on the hold's ledger and becomes the
    hold's, as the fee always was, so funds is unchanged and never smaller
    than what is still held (mayWithdraw). The box keeps every coin it had.
    Lines are anonymised, never cut, so every count in the box's record and
    every number on a board still adds up. The one thing that goes is what
    the register owed into their pack (#4258): no ledger counts it, it was
    theirs alone, and it goes with them like the gold in their pack.

    The three files are written only when something in them changed, and
    the answer says whether every write that was needed took, so the list
    waits for the next start when one did not. Counts only; the log never
    names them.
  */
  function release(who) {
    var mine = function (pid) { var n = Number(pid) || 0; return n > 0 && who.profile(n); };
    var has = function (o, k) { return Object.prototype.hasOwnProperty.call(o, k); };
    var c = { claims: 0, masterKeys: 0, offices: 0, posts: 0, handedBack: 0, owed: 0, lines: 0,
              box: 0, boxRecord: 0, guests: 0, owing: 0, arrears: 0, words: 0, storage: 0, cells: 0, taxes: 0, lost: 0 };
    var reg = false, lawChanged = false, beds = false;
    Object.keys(rideJourneys).forEach(function(pid) {
      if (mine(pid)) { delete rideJourneys[pid]; c.journeys=(c.journeys || 0)+1; reg=true; }
    });
    var b;
    for (b in claims) {
      if (!has(claims, b)) { continue; }
      if (mine(claims[b].by)) { delete claims[b]; claimEnded(b); c.claims++; reg = true; continue; }
      if (claims[b].master && mine(claims[b].master.for)) { delete claims[b].master; c.masterKeys++; reg = true; }
    }
    // Rent they still owed on a place they no longer held (#3893) goes with them.
    for (var ab in arrears) {
      if (!has(arrears, ab)) { continue; }
      var debts = arrears[ab].filter(function (x) { return !mine(x.by); });
      if (debts.length === arrears[ab].length) { continue; }
      c.arrears += arrears[ab].length - debts.length;
      reg = true;
      if (debts.length) { arrears[ab] = debts; } else { delete arrears[ab]; }
    }
    for (var key in law.held) {
      if (!has(law.held, key)) { continue; }
      var accts = law.held[key];
      for (var acct in accts) {
        if (has(accts, acct) && accts[acct] && mine(accts[acct].pid)) { delete accts[acct]; c.offices++; lawChanged = true; }
      }
      if (!Object.keys(accts).length) { delete law.held[key]; }
    }
    Object.keys(law.cellBy).forEach(function (d) { if (mine(law.cellBy[d].pid)) { delete law.cellBy[d]; c.cells++; lawChanged = true; } });
    Object.keys(law.cellIn).forEach(function (d) {
      var kept = law.cellIn[d].people.filter(function (p) { return !mine(p.pid); });
      if (kept.length !== law.cellIn[d].people.length) { law.cellIn[d].people = kept; c.cells++; lawChanged = true; }
    });
    // Older box records only have the recipient's name. Link them by hold
    // and item number to a return, a waiting item or a newer record. Two
    // characters can have the same name (#11026).
    var forDeleted = Object.create(null);
    function addressedToDeleted(hold, row) {
      return row.forPid ? mine(row.forPid) : row.forName && forDeleted[hold + ':' + row.n];
    }
    var at = Date.now();
    for (var h in notices) {
      if (!has(notices, h) || !Array.isArray(notices[h])) { continue; }
      var list = notices[h];
      for (var i = 0; i < list.length; i++) {
        var n = list[i];
        if (!n || typeof n !== 'object') { continue; }
        var touched = false;
        if (mine(n.by)) {
          if (n.parcel && n.parcel.boxed) { forDeleted[h + ':' + n.parcel.boxed] = true; }
          // A parcel of theirs still going into somebody's pack stays up until that lands (#4560).
          var going = !!n.parcel && !n.down && parcelBusy(h, i, n);
          if (!n.down && !going) { n.down = at; n.downBy = 0; c.posts++; }
          n.by = 0;
          // A letter somebody else already has is theirs to keep, name and words.
          if (!(n.letter && n.delivered && n.deliveredTo && !mine(n.deliveredTo))) { n.name = 'somebody'; delete n.text; }
          delete n.title; delete n.to;
          delete n.boardSubmission;
          // What a parcel of theirs held goes into the box with no name on it, for the
          // hold's officers, as what they put in the box does (#4560).
          if (!going && !n.delivered && parcelToBox(h, n)) { c.box++; }
          touched = true;
        }
        if (mine(n.taken)) {
          if (!n.down) { n.takenName = null; c.handedBack++; }
          else { n.takenName = 'somebody'; }
          n.taken = 0;
          touched = true;
        }
        if (mine(n.owedTo)) {
          if ((Math.floor(Number(n.owed)) || 0) > 0) { c.owed++; }
          n.owed = 0;
          n.owedTo = 0;
          touched = true;
        }
        if (mine(n.deliveredTo)) { n.deliveredTo = 0; if (n.letter) { delete n.text; } touched = true; }
        if (n.signed && mine(n.signed.pid)) { delete n.signed; touched = true; }
        // A letter for this character is for nobody now: the profile comes back as a new character (#4834).
        if (mine(n.toPid)) { n.toPid = 0; touched = true; }
        if (mine(n.downBy)) { n.downBy = 0; touched = true; }
        if (mine(n.doneBy)) { n.doneBy = 0; touched = true; }
        if (touched) { c.lines++; reg = true; }
      }
    }
    // A pending deposit can land after this save. Keep the pack receipt
    // and the goods, but do not put the deleted recipient back.
    debits.forEach(function (debit) {
      if (!debit || debit.kind !== 'box-left' || !debit.data || !mine(debit.data.toPid)) { return; }
      debit.data.toPid = 0; debit.data.to = 'somebody'; c.box++; reg = true;
    });
    for (var bh in dropbox) {
      if (!has(dropbox, bh) || !dropbox[bh] || typeof dropbox[bh] !== 'object') { continue; }
      var d = dropbox[bh];
      var record = Array.isArray(d.log) ? d.log : [];
      record.forEach(function (row) {
        if (row && row.n && mine(row.forPid)) { forDeleted[bh + ':' + row.n] = true; }
      });
      var items = Array.isArray(d.items) ? d.items : [];
      for (var j = 0; j < items.length; j++) {
        var it = items[j];
        if (it && mine(it.by)) { it.by = 0; it.name = 'somebody'; delete it.rent; c.box++; reg = true; }
        if (it && addressedToDeleted(bh, it)) {
          if (it.n) { forDeleted[bh + ':' + it.n] = true; }
          it.forPid = 0; it.forName = 'somebody'; c.box++; reg = true;
        }
      }
      for (var k = 0; k < record.length; k++) {
        var l = record[k];
        if (!l) { continue; }
        var named = false;
        if (mine(l.who)) { l.who = 0; l.whoName = 'somebody'; named = true; }
        if (mine(l.by)) { l.by = 0; l.byName = 'somebody'; named = true; }
        if (addressedToDeleted(bh, l)) {
          l.forPid = 0; l.forName = 'somebody'; named = true;
        }
        if (named) { c.boxRecord++; reg = true; }
      }
    }
    for (var bb in bedBook.guests) {
      if (!bedHas(bedBook.guests, bb)) { continue; }
      var row = bedBook.guests[bb];
      for (var gp in row) {
        if (bedHas(row, gp) && (mine(gp) || mine(row[gp] && row[gp].by))) { delete row[gp]; c.guests++; beds = true; }
      }
      if (!Object.keys(row).length) { delete bedBook.guests[bb]; }
    }
    for (var op in owing) {
      if (has(owing, op) && mine(op)) { c.owing += owing[op].length; delete owing[op]; reg = true; }
    }
    // Tax they owe is nobody's debt now, and the weeks counted for what they held stop.
    for (var ch in courtBook.holds) {
      for (var tp in courtBook.holds[ch].owed) { if (mine(tp)) { delete courtBook.holds[ch].owed[tp]; c.taxes++; reg = true; } }
    }
    for (var ck in courtBook.clocks) { if (mine(courtBook.clocks[ck].by)) { delete courtBook.clocks[ck]; reg = true; } }
    // What they had in a city that fell (#10494) has nobody to go back to.
    var lostLeft = lostBook.rows.filter(function (r) { return !mine(r.by); });
    if (lostLeft.length !== lostBook.rows.length) { c.lost = lostBook.rows.length - lostLeft.length; lostBook.rows = lostLeft; reg = true; }
    Object.keys(lostBook.dead).forEach(function (pid) { if (mine(pid)) { delete lostBook.dead[pid]; reg = true; } });
    // Storage they claimed (#7471) opens for anybody, with what is in it left in it.
    for (var sd in storage) {
      if (has(storage, sd) && mine(storage[sd].by)) { delete storage[sd]; turnLock(sd, false); c.storage++; reg = true; }
    }
    var words = [];
    for (var wi = 0; wi < wordBook.list.length; wi++) {
      var wd = wordBook.list[wi];
      if (mine(wd.holder)) { c.words++; reg = true; continue; }
      var others = wd.by.filter(function (p) { return !mine(p); });
      if (others.length !== wd.by.length) { wd.by = others; wd.looks = []; c.words++; reg = true; }
      words.push(wd);
    }
    wordBook.list = words;
    var saved = true;
    if (reg && !save()) { saved = false; }
    if (lawChanged && !saveLaw()) { saved = false; }
    if (beds && !saveBedBook()) { saved = false; }
    if (c.claims) { pushAll(); }
    return { counts: c, saved: saved };
  }

  /*
    A STAFF RENAME REACHES WHAT THEY HOLD NOW (#10894). A claim, a storage
    claim, an office, a bed they may sleep in, rent they still owe and the
    tax a hold counts against them each copied the holder's name when it
    was made, and /rename wrote only the appearance, so a door went on
    saying "held by" the old name. staff-rename.ts asks every part that
    keeps such a copy, after the appearance is written, and this is this
    block's part: the rows naming this profile as their holder now carry
    the new name. What was written at the time keeps the name it was
    written under: a notice board post, a letter, the drop box and its
    record.
  */
  function renamed(pid, name) {
    var p = Number(pid) || 0, n = String(name || '');
    var has = function (o, k) { return Object.prototype.hasOwnProperty.call(o, k); };
    var c = { claims: 0, storage: 0, offices: 0, guests: 0, owing: 0, taxes: 0 };
    if (!(p > 0) || !n) { return { counts: c, saved: true }; }
    var reg = false, lawChanged = false, beds = false;
    for (var b in claims) {
      if (has(claims, b) && Number(claims[b].by) === p && claims[b].name !== n) { claims[b].name = n; c.claims++; reg = true; }
    }
    for (var sd in storage) {
      if (has(storage, sd) && Number(storage[sd].by) === p && storage[sd].name !== n) { storage[sd].name = n; c.storage++; reg = true; }
    }
    for (var ab in arrears) {
      if (!has(arrears, ab)) { continue; }
      arrears[ab].forEach(function (x) { if (Number(x.by) === p && x.name !== n) { x.name = n; c.owing++; reg = true; } });
    }
    for (var ch in courtBook.holds) {
      var owed = courtBook.holds[ch].owed;
      if (has(owed, String(p)) && owed[p].name !== n) { owed[p].name = n; c.taxes++; reg = true; }
    }
    var office = n.slice(0, 60);
    for (var key in law.held) {
      if (!has(law.held, key)) { continue; }
      var accts = law.held[key];
      for (var acct in accts) {
        if (has(accts, acct) && accts[acct] && Number(accts[acct].pid) === p && accts[acct].name !== office) {
          accts[acct].name = office; c.offices++; lawChanged = true;
        }
      }
    }
    var guest = n.slice(0, GUEST_NAME_MAX);
    for (var bb in bedBook.guests) {
      if (!bedHas(bedBook.guests, bb)) { continue; }
      var row = bedBook.guests[bb];
      if (bedHas(row, String(p)) && row[p].name !== guest) { row[p].name = guest; c.guests++; beds = true; }
    }
    var saved = true;
    if (reg && !save()) { saved = false; }
    if (lawChanged && !saveLaw()) { saved = false; }
    if (beds && !saveBedBook()) { saved = false; }
    if (c.claims || c.storage) { pushAll(); }
    return { counts: c, saved: saved };
  }

  if (typeof g.__thornswoodRelease === 'function') { g.__thornswoodRelease('property', release); }
  (g.__thornswoodRenamed = g.__thornswoodRenamed || {}).property = renamed;
  rolesRead();

  ready();
  g.__thornswoodProperty = {
    // The staff pages' lists and changes: staff-people.ts checks who asks and writes the log.
    staff: { claims: staffClaims, more: staffClaimMore, place: staffPlace,
             storagePlace: function (desc) { var c = storageHolder(desc); return c ? staffPlace(c.cell, true) : null; },
             boardPlace: staffBoardPlace, chests: staffChests, rename: staffRename, addDays: staffDays, locks: staffLocks,
             assign: staffAssign, unclaim: staffUnclaim, storage: staffStorage, storageRename: staffStorageRename, storageAssign: staffStorageAssign,
             lost: staffLost, lostItems: lostItems, giveLost: staffGiveLost, returnLost: staffReturnLost,
             storageItems: function (desc) { return boxItems(idOf(desc)); }, pack: boxItems, rents: staffRents, forgive: staffForgive,
             boards: staffBoards, wall: staffWall, takedown: staffTakedown },
    command: command, touched: touched, here: here, claim: claim, deeds: deeds,
    doorLine: doorLine, DOOR_LINE_PROPERTY: DOOR_LINE_PROPERTY,
    holderOf: holderOf, buildingOf: buildingOf, nameOf: nameOf, giveDeed: giveDeed, nobodysPlace: nobodysPlace,
    // A faction's base (#8110). See A FACTION'S BASE.
    placeHolder: placeHolder, holdsPlace: holdsPlace, grantPlace: grantPlace, freePlaces: freePlaces, factionName: factionName, factionHolder: factionHolder,
    grantFaction: grantFaction, factionMember: factionMember, leadsFaction: leadsFaction, isCopyBase: isCopyBase,
    setLock: setLock, mold: mold, cutKey: cutKey, mayPass: mayPass, mayLock: mayLock,
    holdsKey: holdsKey, holdsMold: holdsMold, holdsDeed: holdsDeed, pageRow: pageRow, spotOf: spotOf,
    // The live mold (#4837). See A MOLD CUTS KEYS ONLY FOR THE CLAIM IT WAS PRESSED FOR.
    liveMold: liveMold,
    // The master key (#2254). See MASTER KEYS in locks and keys.
    holdsMasterKey: holdsMasterKey, masterLabel: masterLabel, liveMaster: liveMaster,
    masterKeysOf: masterKeysOf, MASTER_KEY: MASTER_KEY,
    giveNamed: giveNamed, doorsOf: doorsOf, push: push, ownedBy: ownedBy,
    wayOut: wayOut, holdOfBuilding: holdOfBuilding,
    // The one lock the server keeps for everybody (#9062). See HOW A LOCK WORKS HERE.
    lockedNow: lockedNow, turnLock: turnLock, waysIn: waysIn, buildingLocked: buildingLocked,
    lockBuilding: lockBuilding, latchWaysOut: latchWaysOut, claimEnded: claimEnded, OWN_PROPERTY: OWN_PROPERTY,
    // Word to the holder (#2680): a picked lock and a presented deed.
    picked: picked, recordWord: recordWord, wordTick: wordTick, wordText: wordText,
    wordWhen: wordWhen, wordRules: wordRules, lookOf: lookOf, WORD_DEFAULTS: WORD_DEFAULTS,
    wordBook: function () { return wordBook; },
    pushAll: pushAll, touchedBench: touchedBench, moldInHand: moldInHand,
    // A bench's chests (#3159). See THE OWNER'S CHESTS FEED THE BENCH.
    benchStock: benchStock, stockFor: stockFor, STOCK_PROPERTY: STOCK_PROPERTY,
    takeBlankMold: takeBlankMold, blankMoldsExist: blankMoldsExist,
    keyLabel: keyLabel, moldLabel: moldLabel, deedLabel: deedLabel, placeOf: placeOf,
    LABEL_NO: LABEL_NO,
    KEY: KEY, MOLD: MOLD,
    BENCH_PROPERTY: BENCH_PROPERTY, FORGE: FORGE,
    lapseDays: lapseDays, lapsesAt: lapsesAt, DEED: DEED, DOOR_MEMORY_MS: DOOR_MEMORY_MS,
    coversGround: coversGround, groundHere: groundHere,
    DOOR_PROPERTY: DOOR_PROPERTY,
    claims: function () { return claims; },
    // The hold offices (#2551), every one a Discord role: officeOf is the one place.
    officeOf: officeOf, officeView: officeView, officeCmd: officeCmd, HOLD_TOWN: HOLD_TOWN, seatTitle: seatTitle,
    isJarl: isJarl, isJarlOf: isJarlOf, jarlHoldsOf: jarlHoldsOf, isCourtOf: isCourtOf,
    rolesRead: rolesRead, held: function () { return JSON.parse(JSON.stringify(law.held)); },
    isSteward: isSteward, isStewardOf: isStewardOf, stewardHoldsOf: stewardHoldsOf,
    steps: function () { return Object.assign({}, steps); },
    // What a deleted character held, let go at server start (#2351).
    release: release,
    isGuard: isGuard, guardHoldsOf: guardHoldsOf, jailHoldOf: jailHoldOf, cellLocked: cellLocked,
    lockCell: lockCell,
    jailOfBuilding: jailOfBuilding, jailRoadHolds: jailRoadHolds, isPalace: isPalace, jailKeyHold: jailKeyHold, lockedJailHere: lockedJailHere,
    JAIL_KEY: JAIL_KEY,
    rideJourney: function(pid) { return rideJourneys[String(pid)] || null; },
    boardRideJourney: function(pid,trip) {
      var key=String(pid),current=rideJourneys[key];
      if(!current||current.at!==trip.at||current.desc!==trip.desc||current.deckMarker!==trip.deckMarker)return false;
      if(current.deckBoarded)return true;
      current.deckBoarded=true;
      if(save(true))return true;
      delete current.deckBoarded;return false;
    },
    finishRideJourney: function(pid,trip) {
      var key=String(pid), current=rideJourneys[key];
      if (!current || current.at!==trip.at || current.desc!==trip.desc) return false;
      delete rideJourneys[key];
      if (save(true)) return true;
      rideJourneys[key]=current;
      return false;
    },
    dropboxCmd: dropboxCmd, boxView: boxView, payFare: payFare, boxShipped: boxShipped, boxOfficer: boxOfficer, boxKeep: boxKeep, boxStallRent: boxStallRent,
    dropbox: function () { return dropbox; },
    deposit: deposit, settlePacks: packTick, LEDGER_HOLDS: LEDGER_HOLDS,
    withdraw: withdraw, mayWithdraw: mayWithdraw, heldOn: heldOn,
    haulTenth: haulTenth, haulTick: haulTick, saleCuts: saleCuts, inCompany: inCompany,
    holdStanding: holdStanding,
    rentDue: rentDue, funds: function () { return funds; },
    // Weekly upkeep (#4564): what the property page of K shows of it.
    upkeepOf: upkeepOf, upkeepCmd: upkeepCmd, upkeepTick: upkeepTick,
    // Storage, giving a claim up and staff ending one (#7471). See STORAGE.
    storageOf: storageOf, storageHolder: storageHolder, storageOpened: storageOpened, ownerOfPlace: ownerOfPlace, robbedFaction: robbedFaction,
    storageLine: storageLine, storageClaim: storageClaim, storageLock: storageLock, unclaimFor: unclaimFor, STORAGE_LINE_PROPERTY: STORAGE_LINE_PROPERTY,
    storage: function () { return storage; }, storageHouse: storageHouse,
    emptiedAtStart: emptiedAtStart, claimRulesOnce: claimRulesOnce, shutCellsOnce: shutCellsOnce,
    // What people had in a city that fell (#10494), for the world events block.
    // And what the dead for good leave, for the Soul Cairn block.
    deadBefore: deadBefore, deathTakes: deathTakes, deathReturns: deathReturns, deathPackStays: deathPackStays, deadSettled: deadSettled, deadOnBook: deadOnBook,
    eventTakes: eventTakes, finishTaking: finishTaking, heldInside: heldInside, shutPlan: shutPlan, turnShut: turnShut, openShut: openShut,
    // A group's coffer. See A GROUP'S COFFER.
    officeHolders: officeHolders, isStaffHere: isStaffHere, hallOf: hallOf, hallCellOf: hallCellOf,
    courtChestFor: courtChestFor, courtPour: courtPour, courtMoney: courtMoney, courtTax: courtTax, courtTaxDone: courtTaxDone,
    countTaxes: countTaxes, taxStarts: taxStarts, taxesOf: taxesOf, taxOn: taxOn,
    standsAt: standsAt, chestFor: chestFor, cofferTaken: cofferTaken, cofferLeft: cofferLeft,
    // Rent still owed on a place by somebody who no longer holds it (#3893).
    arrears: function () { return arrears; },
    notices: function () { return notices; }, takedown: takedown, unpin: unpin,
    // A notice in an office's name, with no fee (#513). See the world stage block.
    officePost: officePost,
    boardRuleRows:boardRuleRows, setBoardRule:setBoardRule,
    jobsOf:jobsOf, finishedOf:finishedOf, owedGold:owedGold, dropJob:dropJob, boards: function () { return boards; }, boardHere: boardHere, boardPanel: boardPanel, postExact: postExact,
    submitBoard: submitBoard, boardSubmissions: boardSubmissions,
    hangBoard: hangBoard, boardUp: boardUp, dropBoard: dropBoard,
    standBoard: standBoard, standBoards: standBoards, boardActivated: boardActivated,
    boxOffset: boxOffset, boardAngle: boardAngle,
    standBench: standBench, standBenches: standBenches,
    benchRefs: function () { return Object.assign({}, benchRefs); },
    roomFishingSpot: function (ref) {
      var s = roomStations.roomFishing;
      return !!s && ref === benchRefs.roomFishing && refStands(ref, s.base, s.cell);
    },
    WOODWORKING_BENCHES: WOODWORKING_BENCHES,
    STATIONS_THE_SERVER_STANDS: STATIONS_THE_SERVER_STANDS,
    standStation: standStation, stationOf: stationOf, takeStation: takeStation,
    lettersView: lettersView, lettersCarried: lettersCarried,
    // An item's name the way the box names it, for the trade ships' dock (#2700).
    itemName: itemName, baseItemName: baseItemName
  };
  plog('ready,', Object.keys(BUILDING_BY_DOOR).length, 'doors across',
       Object.keys(BUILDING_NAME).length, 'buildings,',
       Object.keys(WAY_OUT).length, 'of the doors a way out, and',
       Object.keys(claims).length, 'claim(s)');
})();
// ==== end thornswood property ====

