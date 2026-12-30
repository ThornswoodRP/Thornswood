'use strict';
/*
  stand-in-server.js

  #5198. The server the scenario harnesses run the WHOLE of game/gamemode.js
  against: the fork's engine, reduced to what the gamemode can see of it, and
  answering each message in the order the fork does. A scenario harness
  (test-scenario-*.js) builds a world with it, loads the gamemode, and then
  does what people do (open a door, put a thing in a chest, say a line from
  the K panel, make something at a bench), each through the same steps the
  engine takes, so a gamemode that only works when its handlers are called in
  some other order, or with arguments the engine never sends, fails here.

  What is taken from the fork, and where (skymp5-server, at the pin):

    loading   ts/gamemodeLoad.ts requireTemp: the file is copied into a fresh
              temp folder and required from there, so __filename and
              __dirname are that folder, not game/. globalThis.mp is the
              server object, kept across reloads; __thornswoodGamemodeLoaded
              is deleted before each load and called after it with
              { reload, clientScriptsChanged }. A reload is the same process
              (same globalThis); a restart or a crash is a new one, with the
              change forms read back through JSON the way the database does.
    events    cpp/addon/ScampServerListener.cpp OnMpApiEvent: the handler is
              mp[name]; none means allowed; its arguments are the event's JSON
              array parsed one element at a time; undefined means allowed,
              false means blocked; a throw is logged and the event is ALLOWED.
              Anything else it answers is not a boolean the engine can read,
              and is a fault here.
    activate  cpp/server_guest_lib/MpObjectReference.cpp Activate: onActivate
              first; blocked means nothing opens. Allowed, a container opens
              for the actor (ProcessActivateNormal: occupant, isOpen) unless
              somebody else holds it within 512 units in the same cell, and a
              bench (FURN) within 256. A second activation of what you hold
              open closes it and fires no event (ProcessActivateSecond).
              A press on a locked reference is never sent by an honest
              client (activationService.ts), and the engine refuses one that
              arrives anyway before onActivate (#9062): the lock is the
              server's, isLocked, one for everybody. The lock is asked
              before onActivate is raised (MpObjectReference::LockLetsPress),
              so a refused press reaches no gamemode. A latched way out (lockLatch, a door
              that teleports) goes through and stays locked. A door made
              with teleport: { door, cell, pos } is one half of a load door
              and shares its lock with the half named (LockHolder): locking
              either locks both. pick() is the
              lockpicking game won: the lock opens for everybody and
              onLockOpened says who and how (LockOpenedEvent).
    put/take  MpObjectReference PutItem/TakeItem: the engine refuses (throws,
              no event) unless the actor holds the container open; then
              onPutItem/onTakeItem, and only when allowed do the items move
              (PutItemEvent/TakeItemEvent OnFireSuccess).
    craft     CraftService: onCraftWork first, which may set craftWork.ms only
              inside its own event (CraftWorkBinding); blocked means nothing
              starts. After the work time, onCraft with the entries it would
              take; allowed, the inputs leave the pack and the output (or the
              craftOutput the gamemode set) goes in; blocked, nothing moves.
    eat       MpActor::OnEquip: an ALCH or INGR record in the pack fires
              onEatItem, which alone may set eatItemScale (EatItemScaleBinding);
              then one leaves the pack whatever the handler answered.
    poison    ActionListener::OnPoisonWeapon: a poison in the pack put on the
              weapon in hand. The bottle leaves the pack, the poison goes on
              the weapon, then onWeaponPoisoned, whose answer changes nothing.
    read      MpActor::OnEquip of a book in the pack: onReadBook, then, unless
              it answered false, a spell tome teaches its spell and is spent
              (ReadBookEvent::OnFireSuccess).
    spells    PapyrusActor AddSpell, RemoveSpell, GetSpellCount and
              GetNthSpell, excluding inherited entries. getActorLearnedSpells
              returns the full change form list used by atomic knowledge CAS.
    death     MpActor: onDying, then onDeath, then onRespawn after the delay.
    quests    PapyrusQuest IsStageDone and SetStage: which stages are done,
              until putRoomsBack puts the quest back.
    animate   ActionListener: an animation the client sends for its own
              character is kept as lastAnimEvent (OnUpdateAnimation); a
              movement that is not Standing clears it (OnUpdateMovement), and
              so does coming into the world (PartOne::SetUserActor).
    login     ts/systems/thornswoodLogin.ts: mp.onThornswoodLogin({ userId,
              profileId, nonce, proof: null }) at the login; > 0 hands that
              profile over, 0 refuses. When it waits, the client answers once
              on the same connection before the actor enters onlinePlayers.
    mp        cpp/addon/ScampServer.cpp: the methods the server object has,
              from the one list in stand-in-engine.js (#9753). A method it
              does not have is not there here either, so calling one throws
              as it would live. One it has that this does not model gives
              that list's quiet answer and is counted in unmodeled.
    props     cpp/addon/property_bindings: the built-in keys (inventory,
              locationalData, pos, isOpen, craftWork and the rest) and the
              custom ones. A custom key that was never made with
              makeProperty throws "Property 'x' doesn't exist" (outside the
              private. prefix), as CustomPropertyBinding does; a second
              makeProperty of one name throws, as MakeProperty's isUnique does.
    forms     cpp/server_guest_lib/FormDesc.cpp: descriptors and ids by the
              load order, light plugins as 0xFE000000 | index << 12 | id.

  Lines from a person's game (the front plugin, the K panel, the chat) reach
  the gamemode the way they reach the real one: posted to the voice service,
  which the gamemode polls (GET /commands), and what it says goes back to the
  voice service (POST /say). say() and heard() are those two; a private notice
  to one person (POST /say-targeted) is heard the same way and answered as the
  relay answers it. Whatever else
  the gamemode posts the voice service (the text mutes, the staff silences)
  is kept in w.toVoice.

  Read only, apart from its temp folders, which done() removes.
*/
const fs = require('fs');
const os = require('os');
const crypto = require('crypto');
const path = require('path');
const vm = require('vm');
const standInEngine = require('./stand-in-engine');
const gamemodeSource = require('../scripts/dev/gamemode-source.js');
const { mintPass, passLoginKey, loginMac } = require('../scripts/bot/bot.js');

const REPO_DIR = path.join(__dirname, '..');
const CR = String.fromCharCode(13);
const GAME_DIR = path.join(REPO_DIR, 'game');

// One build per harness process. The worlds and their NPC catalogue see
// the same source, without reading or refreshing the checkout's joined file.
let buildText;
function builtGamemode() {
  if (buildText === undefined) { buildText = gamemodeSource.build(); }
  return buildText;
}

/*
  The realm's game clock, as the engine keeps and answers it (GameClock.h
  RealmClock, ScampServer.cpp GetRealmClock and SetRealmClock): the anchor set
  last, all zeros at rate 1 until one is. get() answers with the time now and
  the game's time at that moment, never the anchor, so realMs is not 0 on a
  clock nobody set (#9741). now is the world's clock, ms since 1970.
*/
const MAX_ANCHOR_MS = 100000000000000;
function realmClock(now) {
  let anchor = { realMs: 0, gameMs: 0, rate: 1 };
  return {
    get: function () {
      const real = now();
      const game = anchor.realMs === 0 ? real : anchor.gameMs + Math.max(0, real - anchor.realMs) * anchor.rate;
      return { realMs: real, gameMs: game, rate: anchor.rate };
    },
    set: function (realMs, gameMs, rate) {
      if (arguments.length !== 3 || typeof realMs !== 'number' || typeof gameMs !== 'number' || typeof rate !== 'number') {
        throw new Error('Realm clock requires real/game milliseconds and a rate');
      }
      const whole = Number.isInteger(realMs) && Number.isInteger(gameMs) && Number.isInteger(rate);
      if (!whole || realMs < 0 || realMs > MAX_ANCHOR_MS || gameMs < 0 || gameMs > MAX_ANCHOR_MS || rate < 1 || rate > 60) {
        throw new Error('Invalid realm clock numbers');
      }
      if (realMs === 0 && (gameMs !== 0 || rate !== 1)) { throw new Error('Invalid realm clock settings'); }
      anchor = { realMs: realMs, gameMs: gameMs, rate: rate };
    }
  };
}
/* The built-in keys (PropertyBindingFactory.cpp). Everything else is custom.
   #6628 paired native API: ThornswoodRP/skymp#175, 17ca822f8747b75c384f26266aa3ebb3f9f92d9a:
   cpp/addon/property_bindings/IsGodModeBinding.cpp (strict boolean),
   cpp/server_guest_lib/MpActor.cpp (runtime-bound getter/dead-enable refusal),
   cpp/addon/ScampServer.cpp GetNpcAIState (NPC safety flags).
   This models that compiled addon, not availability in an older engine pin. */
const BUILT_IN = ['actorNeighbors', 'angle', 'appearance', 'baseDesc', 'blowDamage', 'craftOutput', 'craftStock', 'craftWork',
  'dyingHealth', 'eatItemScale', 'equipment', 'inventory', 'isDead', 'isGodMode', 'isDisabled', 'isOnline', 'isOpen',
  'locationalData', 'neighbors', 'onlinePlayers', 'percentages', 'pos', 'profileId', 'spawnPoint',
  'spellCastDurationMult', 'type', 'worldOrCellDesc', 'idx', 'consoleCommandsAllowed', 'spawnDelay',
  'templateChain', 'lastAnimEvent', 'respawnPercentages', 'valueAdds',
  // #9823: HitModsBinding, what the tree's perks do to a hit, in memory only.
  'hitMods',
  // #9062: IsLockedBinding and LockLatchBinding, booleans
  // (NapiHelper::ExtractBoolean), kept in the reference's change form, so
  // over a restart. A latch takes only on a door that teleports.
  'isLocked', 'lockLatch',
  // OwnerBinding (ThornswoodRP/skymp#369, Thornswood #9080): who owns a reference, as the gamemode says.
  'owner'];
const PRIVATE = 'private.';

const CONTAINER_REACH = 512, BENCH_REACH = 256, WORK_REACH = 512;
/* A person's half when the scenario names only the profession. */
const FIRST_HALF = { smith: 'platewright', cook: 'hearthcook', tailor: 'liverywright', alchemist: 'physicker',
  woodworker: 'woodwright', enchanter: 'wardweaver', warrior: 'bulwark' };
/* Each profession's two halves (progression.ts TABLE): the other one is the sister half. */
const HALVES = { warrior: ['bulwark', 'berserker'], alchemist: ['blightbrewer', 'physicker'], cook: ['hearthcook', 'confectioner'],
  smith: ['platewright', 'edgewright'], enchanter: ['bladebinder', 'wardweaver'], tailor: ['liverywright', 'haberdasher'],
  woodworker: ['charburner', 'woodwright'] };

/*
  What JSON.parse(JSON.stringify(v)) gives, which is what the engine's
  properties go through, made without writing and reading the text: a
  scenario's days copy positions and inventories millions of times. Plain
  arrays and objects only; anything else (a Date or anything with toJSON, a
  class instance, a cycle) takes the text round trip itself.
*/
/*
  The stand-in's timers, soonest first: a binary heap on (at, seq), so a step
  of the clock finds the next timer without walking every live one. moved()
  is for the front timer after its time was put later (an interval's next run).
*/
function timerQueue() {
  const heap = [];
  function before(a, b) { return a.at < b.at || (a.at === b.at && a.seq < b.seq); }
  function swap(i, j) { const t = heap[i]; heap[i] = heap[j]; heap[j] = t; }
  function down(i) {
    for (;;) {
      const l = 2 * i + 1, r = l + 1;
      let m = i;
      if (l < heap.length && before(heap[l], heap[m])) { m = l; }
      if (r < heap.length && before(heap[r], heap[m])) { m = r; }
      if (m === i) { return; }
      swap(i, m); i = m;
    }
  }
  return {
    size: function () { return heap.length; },
    peek: function () { return heap[0]; },
    push: function (t) {
      heap.push(t);
      let i = heap.length - 1;
      while (i > 0) { const p = (i - 1) >> 1; if (!before(heap[i], heap[p])) { break; } swap(i, p); i = p; }
    },
    pop: function () {
      const last = heap.pop();
      if (heap.length) { heap[0] = last; down(0); }
    },
    moved: function () { down(0); }
  };
}
function copy(v) { return v === undefined ? undefined : jsonValue(v, 0); }
function jsonValue(v, depth) {
  switch (typeof v) {
    case 'string': case 'boolean': return v;
    case 'number': return Number.isFinite(v) ? (v === 0 ? 0 : v) : null;
    case 'object': {
      if (v === null) { return null; }
      if (depth > 64) { return JSON.parse(JSON.stringify(v)); }
      const proto = Object.getPrototypeOf(v);
      if (proto === Array.prototype) {
        const out = new Array(v.length);
        for (let i = 0; i < v.length; i++) {
          const x = v[i];
          out[i] = (x === undefined || typeof x === 'function' || typeof x === 'symbol') ? null : jsonValue(x, depth + 1);
        }
        return out;
      }
      if ((proto === Object.prototype || proto === null) && typeof v.toJSON !== 'function') {
        const out = {};
        for (const k of Object.keys(v)) {
          const x = v[k];
          if (x === undefined || typeof x === 'function' || typeof x === 'symbol') { continue; }
          if (k === '__proto__') { return JSON.parse(JSON.stringify(v)); }
          out[k] = jsonValue(x, depth + 1);
        }
        return out;
      }
      return JSON.parse(JSON.stringify(v));
    }
    default: return JSON.parse(JSON.stringify(v));
  }
}

/*
  The load order the server runs, as FormDesc reads it and as the server's
  settings name it: the order Thornswood-Last.esp was built against
  (last-plugin.json's loadOrder), then the last plugin itself, which is how
  every server loads it (ServerOrder.ps1). The settings used to name no
  plugins at all, so the NPC start's check of its catalogue against them
  (the catalogue names the last plugin too) failed in every main and dev
  world, and since #8094 a failed start closes the server (#8124).
*/
function readLoadOrder() {
  const lp = JSON.parse(fs.readFileSync(path.join(REPO_DIR, 'game', 'data', 'last-plugin.json'), 'utf8')
    .replace(/^﻿/, ''));
  const order = lp.loadOrder.slice();
  const last = String((lp.plugin && lp.plugin.name) || '');
  if (last && !order.some(function (p) { return p.toLowerCase() === last.toLowerCase(); })) { order.push(last); }
  return order;
}
function slots(order) {
  let full = 0, light = 0;
  return order.map(function (file) {
    const isLight = /\.esl$/i.test(file);
    return isLight ? { file: file, light: true, index: light++ } : { file: file, light: false, index: full++ };
  });
}

// The clock a world starts at when it names none: a Monday.
const STARTS_AT = Date.UTC(2026, 9, 26, 12, 0, 0);

/*
  A world. opts:
    name      what the harness is, for the temp folder
    start     the clock at the start, ms since 1970 (default 26 Oct 2026, noon)
    settings  more server-settings.json
    files     { 'private/property.json': object or text } written before boot
    omens     true: the holds draw their omens of the week by chance, as the
              server does. Otherwise they have drawn for the week the world
              starts in, and none is there (drawnOmens below)
    pluginFlags  declared TES4 flags by file name; undeclared provenance is unknown
    gm        an explicit gamemode file (or GM in the environment); otherwise
              the current build from the TypeScript parts
    before    code run in front of the gamemode, in its scope: what a harness
              watches the engine with. Never a changed copy of gamemode.js in
              game/, which every harness that reads that folder would meet (#10125)
    tables    { NAME: value } gamemode tables this world holds in place of the
              build's, as FIRE_SPOTS for the fires a harness stands people at
*/
function world(opts) {
  opts = opts || {};
  const selected = opts.gm || process.env.GM;
  const SRC = selected ? path.resolve(selected) : null;
  const builtText = SRC ? fs.readFileSync(SRC, 'utf8') : builtGamemode();
  const gmText = (opts.before || '') + (SRC ? builtText.split(CR).join('') : builtText);
  const START = process.cwd();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'scenario-' + (opts.name || 'world') + '-'));
  ['data', 'private', 'world'].forEach(function (d) { fs.mkdirSync(path.join(dir, d)); });
  const LOAD_ORDER = opts.loadOrder || readLoadOrder();
  const SETTINGS = Object.assign({
    dataDir: 'data', privDir: 'private', port: 7777, name: 'scenario ' + (opts.name || ''),
    loadOrder: LOAD_ORDER, thornswoodRequirePass: false
  }, opts.settings || {});
  fs.writeFileSync(path.join(dir, 'server-settings.json'), JSON.stringify(SETTINGS));
  /*
    A MAIN OR DEV WORLD STARTS ITS NPCS, the way the server does (#8124).
    The gamemode starts its NPC population on main and dev, and since #8094
    a load whose start failed is closed to everybody. So such a world has
    what the start reads, unless the scenario gives its own: the alpha
    merchant ledger the box is given (New-AlphaMerchantLedger.js) here, and
    the placed cast, declared as the world boots when the scenario declared
    none (w.cast).
  */
  const STARTS_NPCS = /^(main|dev)$/i.test(String(SETTINGS.thornswoodServer || 'main'));
  /*
    The join pass (the join pass block in gamemode.js, #937): every session
    with no valid pass is ended three minutes in, so this server shares a
    passKey with the stand-in's site the way Set-Door.ps1 -Connect copies one,
    and the stand-in's launcher signs each person's pass with it the way
    makePass in site/server.js does.
  */
  const PASS_KEY = crypto.randomBytes(32).toString('base64');
  const files = Object.assign({ 'private/door.json': Object.assign({ passKey: PASS_KEY }, opts.site ? { site: 'https://site.invalid', key: 'door-key' } : {}) },
    STARTS_NPCS ? alphaLedgerFiles() : {}, opts.omens ? {} : drawnOmens(opts.start || STARTS_AT), opts.files || {});
  for (const f in files) {
    const p = path.join(dir, f);
    fs.mkdirSync(path.dirname(p), { recursive: true });
    fs.writeFileSync(p, typeof files[f] === 'string' ? files[f] : JSON.stringify(files[f]));
  }
  /*
    The gamemode's tables (#5191, #5427): the server reads them from
    <root>\gamemode-tables as it loads, the folder Swap.ps1 moves in beside
    gamemode.js, so the stand-in's root has the same folder, copied from the
    one beside the gamemode it runs. The files themselves, also when that
    folder is a junction to the repository's own: copied as a link, a harness's
    tables below would be written into the repository, and Windows refuses the
    link to an ordinary account (EPERM).
  */
  const tablesDir = path.join(SRC ? path.dirname(SRC) : GAME_DIR, 'gamemode-tables');
  fs.cpSync(tablesDir, path.join(dir, 'gamemode-tables'), { recursive: true, dereference: true });
  for (const t in (opts.tables || {})) {
    require('../scripts/dev/GamemodeTables.js').write(t, opts.tables[t], path.join(dir, 'gamemode-tables'));
  }
  process.chdir(dir);

  const SLOTS = slots(LOAD_ORDER);
  let clock = opts.start || STARTS_AT;
  class FakeDate extends Date {
    constructor(...a) { if (a.length) { super(...a); } else { super(clock); } }
    static now() { return clock; }
  }
  const gameClock = realmClock(function () { return clock; });

  // Only readers of w.SRC need a file. Keep it in this world's temporary
  // folder, so the bytes match the boot even if another build runs later.
  let worldSource = SRC;
  const w = {
    dir: dir,
    get SRC() {
      if (!worldSource) {
        const file = path.join(dir, 'gamemode.js');
        fs.writeFileSync(file, builtText, { flag: 'wx' });
        worldSource = file;
      }
      return worldSource;
    },
    faults: [],      // what the engine would refuse or log as an error
    unmodeled: {},   // engine methods and Papyrus calls this does not model, with counts
    missing: {},     // names asked of the server object that the engine does not have, with counts
    threw: [],       // what a timer threw
    did: [],         // [time, actor, kind, what, value]
    said: [],        // POST /say bodies, and the /say-targeted lines a connection took
    toVoice: [],     // every other POST to the voice service: { path, body, at }, e.g. /textmute and /silenced
    notified: [],    // Debug.Notification texts
    log: [],         // the gamemode's console
    // What the engine was told of names (#7476): whether only known names go
    // out, and each listener's set of actors whose names its game is told.
    names: { onlyKnown: false, known: new Map() }
  };
  function fault(text) { w.faults.push(text); }
  function unmodeled(name) { w.unmodeled[name] = (w.unmodeled[name] || 0) + 1; }
  function saw(actor, kind, what, value) { w.did.push([clock, actor, kind, what, value]); }

  // ------------------------------------------------------------ forms --
  w.idOf = function (desc) {
    const s = String(desc);
    const i = s.indexOf(':');
    if (i < 0) { return (0xff000000 + parseInt(s, 16)) >>> 0; }
    const local = parseInt(s.slice(0, i), 16), file = s.slice(i + 1);
    if (local === 0x3c && file === 'Skyrim.esm') { return 0x3c; }
    const slot = SLOTS.find(function (x) { return x.file.toLowerCase() === file.toLowerCase(); });
    if (!slot) { throw new Error(file + ' not found in loaded files'); }
    const mask = slot.light ? 0xfff : 0xffffff;
    if ((local & ~mask) !== 0) { throw new Error(s + ' names no form: ' + file + ' is a ' + (slot.light ? 'light' : 'full') + ' plugin'); }
    return (slot.light ? (0xfe000000 | (slot.index << 12) | local) : ((slot.index << 24) | local)) >>> 0;
  };
  w.descOf = function (id) {
    id = id >>> 0;
    if (id === 0x3c) { return '3c:Skyrim.esm'; }
    if (id >= 0xff000000) { return (id - 0xff000000).toString(16); }
    let slot;
    if ((id >>> 24) === 0xfe) { const li = (id >>> 12) & 0xfff; slot = SLOTS.find(function (x) { return x.light && x.index === li; }); }
    else { const fi = id >>> 24; slot = SLOTS.find(function (x) { return !x.light && x.index === fi; }); }
    if (!slot) { throw new Error('FromFormId failed due to invalid file index (' + id.toString(16) + ')'); }
    return (id & (slot.light ? 0xfff : 0xffffff)).toString(16) + ':' + slot.file;
  };

  /*
    A record as mp.lookupEspmRecordById hands it over (ScampServer.cpp):
    { record: { id, editorId, type, flags, fields: [{ type, data }] },
    fileIndex, isLocalized, toGlobalRecordId }, or {} for an id no plugin has. record.id is
    the id as written in its own file: the top byte is the file's place in
    its own masters, and toGlobalRecordId maps such a local id to the load
    order. The plugins themselves are not here, so every file's masters are
    taken to be all the files before it in the load order, which keeps that
    mapping the engine's in every case a record of this stand-in can reach.
    A field's data may be { ref: desc }, four bytes naming that form as the
    record's own file writes it, { bytes: [...], refs: { offset: desc } },
    bytes with such a form id written at each offset, or { floats: [...] };
    anything else is bytes. Records are only what a harness declared with w.record.
  */
  function slotAt(i) { return SLOTS[i]; }
  function slotIndexOf(id) {
    id = id >>> 0;
    if ((id >>> 24) === 0xfe) { const li = (id >>> 12) & 0xfff; return SLOTS.findIndex(function (x) { return x.light && x.index === li; }); }
    const fi = id >>> 24; return SLOTS.findIndex(function (x) { return !x.light && x.index === fi; });
  }
  function globalOf(slot, objectId) {
    return (slot.light ? (0xfe000000 | (slot.index << 12) | (objectId & 0xfff)) : ((slot.index << 24) | (objectId & 0xffffff))) >>> 0;
  }
  function localIn(fileAt, globalId) {
    const target = slotIndexOf(globalId);
    if (target < 0 || target > fileAt) { throw new Error('a record can only name a form of its own file or its masters'); }
    const object = (globalId >>> 0) & (SLOTS[target].light ? 0xfff : 0xffffff);
    return ((target << 24) | object) >>> 0;   // target === fileAt is the file's own: its masters come first
  }
  function bytesIn(realm, list) { const U = realm.Uint8Array; return new U(list); }
  function lookupRecord(id) {
    const r = records.get(id);
    if (!r || !r.type || id >= 0xff000000) { return {}; }
    const at = slotIndexOf(id);
    if (at < 0) { return {}; }
    const realm = proc ? vm.runInContext('({ Uint8Array: Uint8Array, Object: Object })', proc.box) : { Uint8Array: Uint8Array, Object: Object };
    const fields = (r.fields || []).map(function (f) {
      let data;
      if (f.data && f.data.ref !== undefined) {
        const raw = localIn(at, w.idOf(f.data.ref));
        data = bytesIn(realm, [raw & 0xff, (raw >>> 8) & 0xff, (raw >>> 16) & 0xff, raw >>> 24]);
      } else if (f.data && f.data.bytes) {
        const b = f.data.bytes.slice();
        Object.keys(f.data.refs || {}).forEach(function (off) {
          const raw = localIn(at, w.idOf(f.data.refs[off])), o = Number(off);
          b[o] = raw & 0xff; b[o + 1] = (raw >>> 8) & 0xff; b[o + 2] = (raw >>> 16) & 0xff; b[o + 3] = raw >>> 24;
        });
        data = bytesIn(realm, b);
      } else if (f.data && f.data.floats) {
        const b = Buffer.alloc(4 * f.data.floats.length);
        f.data.floats.forEach(function (x, i) { b.writeFloatLE(x, i * 4); });
        data = bytesIn(realm, Array.from(b));
      } else {
        data = bytesIn(realm, Array.from(f.data || []));
      }
      return { type: f.type, data: data };
    });
    return {
      record: { id: localIn(at, id), editorId: r.editorId || '', type: r.type, flags: r.flags || 0, fields: fields },
      fileIndex: at,
      // ScampServer::LookupEspmRecordById reads the winning file's TES4
      // localization bit (0x80), never the individual record's flags.
      // Undeclared fixture provenance stays unknown, as on an older engine.
      isLocalized: opts.pluginFlags && Object.prototype.hasOwnProperty.call(opts.pluginFlags, SLOTS[at].file)
        ? !!(opts.pluginFlags[SLOTS[at].file] & 0x80) : undefined,
      toGlobalRecordId: function (local) {
        local = local >>> 0;
        const b = local >>> 24;
        return globalOf(b < at ? slotAt(b) : slotAt(at), local);
      }
    };
  }

  /* The placed cast and the runtime identities, as WorldState keeps them. */
  let npcExcluded = new Set();
  let attackTimings = null;
  let npcServerMade = new Set();
  let runtimeIds = new Map(), nextRuntime = 1;
  function runtimeIdentity(id) { if (!runtimeIds.has(id)) { runtimeIds.set(id, nextRuntime++); } return runtimeIds.get(id); }
  let placedActorIds = null;
  function placedCast() {
    if (placedActorIds === null) {
      placedActorIds = [];
      for (const [id, r] of records) { if (r.type === 'ACHR') placedActorIds.push(id); }
      placedActorIds.sort(function (a, b) { return a - b; });
    }
    return placedActorIds;
  }
  function baseOf(row) { try { return w.idOf(row.baseDesc); } catch (e) { return 0; } }
  // MpActor::GetServerMovementSpeeds: the race's movement types, or the
  // Default Object Manager's NPC_Default_MT (walk 80.1, run 370), which every
  // playable race uses (#7312). A record may carry its own { walk, run }.
  function npcSpeeds(row) { return (records.get(baseOf(row)) || {}).movement || { walk: 80.1, run: 370 }; }
  function actorRow(id) {
    const row = store.get(id >>> 0);
    if (!row || row.type !== 'NPC_') { throw new Error('Form with id ' + (id >>> 0).toString(16) + ' is not an actor'); }
    return row;
  }
  function loadPlaced(id) {
    if (store.has(id)) { return store.get(id).type === 'NPC_'; }
    const r = records.get(id);
    const name = (r.fields || []).find(function (f) { return f.type === 'NAME'; });
    const data = (r.fields || []).find(function (f) { return f.type === 'DATA'; });
    if (!name || !name.data || !name.data.ref) { return false; }
    const at = data && data.data && data.data.floats ? data.data.floats : [0, 0, 0, 0, 0, 0];
    store.set(id, {
      type: 'NPC_', profileId: -1, baseDesc: name.data.ref, worldOrCellDesc: r.cell || '3c:Skyrim.esm',
      pos: at.slice(0, 3), angle: at.slice(3, 6).map(function (x) { return x * 180 / Math.PI; }),
      inventory: { entries: [] }, isDead: false, isDisabled: false, isOpen: false
    });
    return true;
  }

  /* What the inventory transactions above share. */
  let savedReceipts = new Map(), savesHeld = false;
  const ITEM_TYPES = ['AMMO', 'ARMO', 'BOOK', 'INGR', 'ALCH', 'SCRL', 'SLGM', 'WEAP', 'MISC', 'LIGH'];   // espm::utils::IsItem
  const ENTRY_INTS = { baseId: 0xffffffff, count: 0xffffffff, enchantmentId: 0xffffffff, poisonId: 0xffffffff, poisonCount: 0xffffffff, soul: 255 };
  const ENTRY_FLOATS = ['health', 'maxCharge', 'chargePercent'];
  const ENTRY_OTHER = ['name', 'removeEnchantmentOnUnequip', 'worn', 'wornLeft', 'made'];
  function inventoryActorId(n) {
    if (typeof n !== 'number' || !Number.isInteger(n) || n <= 0 || n > 0xffffffff) { throw new Error('formId must be a positive uint32 integer'); }
    return n >>> 0;
  }
  function inventorySnapshot(value) {
    const dump = JSON.stringify(value);
    if (dump === undefined || dump.length > 128 * 1024) { throw new Error('Inventory snapshot exceeds 128 KiB'); }
    const json = JSON.parse(dump);
    if (!json || typeof json !== 'object' || Array.isArray(json) || !Array.isArray(json.entries)) { throw new Error('Invalid inventory snapshot'); }
    json.entries.forEach(function (e) {
      if (!e || typeof e !== 'object' || Array.isArray(e)) { throw new Error('Inventory entries must be objects'); }
      if (!('baseId' in e) || !('count' in e)) { throw new Error('Inventory entries require baseId and count'); }
      Object.keys(e).forEach(function (k) {
        if (k in ENTRY_INTS) {
          if (!Number.isInteger(e[k]) || e[k] < 0 || e[k] > ENTRY_INTS[k]) { throw new Error('Inventory integer is outside its native range'); }
        } else if (ENTRY_FLOATS.indexOf(k) >= 0) {
          if (typeof e[k] !== 'number') { throw new Error('Inventory number is outside its native float range'); }
        } else if (ENTRY_OTHER.indexOf(k) < 0) {
          throw new Error('Inventory snapshot cannot be represented exactly');
        }
      });
    });
    return json;
  }
  /* Inventory::FromGamemodeJson (fork, #5819): the pack mp.set(id,
     'inventory', ...) and setInventoriesTogether take. A number its native
     field cannot hold is refused, never wrapped (a count of 4294967296 was
     written as 0), and every entry names an item and holds from 1 to
     4294967295 of it. A whole number written as 4.0 is the number 4. */
  function gamemodePack(value) {
    const json = JSON.parse(JSON.stringify(value === undefined ? null : value));
    if (!json || typeof json !== 'object' || Array.isArray(json) || !Array.isArray(json.entries)) { throw new Error('entries is not a list'); }
    json.entries.forEach(function (e) {
      if (!e || typeof e !== 'object' || Array.isArray(e)) { throw new Error('an inventory entry is not an object'); }
      Object.keys(ENTRY_INTS).forEach(function (k) {
        if (!(k in e) || (e[k] === null && k !== 'baseId' && k !== 'count')) { return; }
        if (!Number.isInteger(e[k]) || e[k] < 0 || e[k] > ENTRY_INTS[k]) { throw new Error(k + ' is ' + JSON.stringify(e[k]) + ', which is not a whole number from 0 to ' + ENTRY_INTS[k]); }
      });
      ENTRY_FLOATS.forEach(function (k) {
        if (k in e && e[k] !== null && (typeof e[k] !== 'number' || !(Math.abs(e[k]) <= 3.4028234663852886e38))) { throw new Error(k + ' is ' + JSON.stringify(e[k]) + ', which is not a number in a float\'s range'); }
      });
      if (!e.baseId || !e.count) { throw new Error('Inventory entry ' + e.baseId + ' x ' + e.count + ': an entry must name an item and hold from 1 to 4294967295 of it'); }
    });
    return json;
  }
  function checkTransactionInventory(inv) {
    let total = 0;
    inv.entries.forEach(function (e) {
      if (!e.baseId || !e.count) { throw new Error('Invalid transaction inventory entry'); }
      total += e.count;
      if (total > 0xffffffff) { throw new Error('Transaction inventory count exceeds its limit'); }
    });
  }
  function sameInventory(a, b) {
    function canon(v) {
      if (Array.isArray(v)) { return v.map(canon); }
      if (v && typeof v === 'object') { const o = {}; Object.keys(v).sort().forEach(function (k) { o[k] = canon(v[k]); }); return o; }
      return v;
    }
    return JSON.stringify(canon(a)) === JSON.stringify(canon(b));
  }
  function receiptOf(row) { return typeof row._inventoryReceipt === 'string' ? row._inventoryReceipt : 'null'; }
  function compareAndSet(id, expectedIn, receipt, nextIn, sequence, profile, property) {
    id = inventoryActorId(id);
    const runtimeAtEntry = runtimeIdentity(id);
    if (!Number.isInteger(sequence) || sequence <= 0 || sequence > Number.MAX_SAFE_INTEGER) { throw new Error('Inventory sequence must be a positive safe integer'); }
    const expected = inventorySnapshot(expectedIn);
    if (typeof receipt !== 'string' || receipt.length < 1 || receipt.length > 1024) { throw new Error('expectedReceipt'); }
    const next = inventorySnapshot(nextIn);
    if (!Number.isInteger(profile) || profile <= 0 || profile > 2147483647) { throw new Error('Inventory profile must be a positive int32 integer'); }
    if (property) {
      if (typeof property.name !== 'string' || !property.name || property.name.length > 128) { throw new Error('property.name'); }
      if (!Number.isInteger(property.expectedLifeGeneration) || property.expectedLifeGeneration < 0) { throw new Error('Inventory lifeGeneration must be a nonnegative safe integer'); }
      if (property.name === '_inventoryReceipt' || BUILT_IN.indexOf(property.name) >= 0 || !made.has(property.name) || madeVisible.has(property.name)) {
        throw new Error('Inventory transaction requires a registered hidden custom property');
      }
      [expected, next].forEach(function (inv) {
        inv.entries.forEach(function (e) {
          const r = records.get(e.baseId >>> 0);
          if (!e.made && (!r || ITEM_TYPES.indexOf(r.type) < 0)) { throw new Error('Invalid inventory transaction base form'); }
        });
      });
    }
    const row = actorRow(id);
    if (runtimeIdentity(id) !== runtimeAtEntry) { return false; }
    if (row.profileId !== profile) { throw new Error('Inventory profile does not match the expected human'); }
    if (receiptOf(row) !== receipt || !sameInventory(row.inventory, expected)) { return false; }
    const identity = w.descOf(id);
    let previous = 0;
    if (receipt !== 'null') {
      const doc = JSON.parse(receipt);
      if (!doc || typeof doc !== 'object' || Object.keys(doc).length !== 3 || doc.actor !== identity || doc.profile !== row.profileId ||
          !Number.isInteger(doc.sequence) || doc.sequence < 0) { throw new Error('Invalid saved inventory receipt'); }
      previous = doc.sequence;
      if (previous === 0) { throw new Error('Invalid saved inventory receipt sequence'); }
    }
    if (sequence <= previous) { throw new Error('Inventory receipt sequence must advance'); }
    checkTransactionInventory(expected);
    checkTransactionInventory(next);
    if (property) {
      if (property.expectedRuntimeIdentity !== undefined && String(property.expectedRuntimeIdentity) !== String(runtimeIdentity(id))) { return false; }
      if (property.expectedLifeGeneration !== (Number(row._skympNpcLifeGeneration) || 0)) { return false; }
      const now = row[property.name] === undefined ? null : row[property.name];
      if (!sameInventory(now, property.expected === undefined ? null : property.expected)) { return false; }
    }
    // Remembered before the write, so the first save after it moves the saved receipt on.
    const key = identity + '|' + row.profileId;
    if (!savedReceipts.has(key) || savedReceipts.get(key).id !== id) { savedReceipts.set(key, { id: id, dump: receiptOf(row) }); }
    row.inventory = copy(next);
    if (property) { row[property.name] = copy(property.replacement); }
    row._inventoryReceipt = JSON.stringify({ actor: identity, profile: row.profileId, sequence: sequence });
    saw(id, 'inventoryTransaction', sequence, copy(next));
    return true;
  }
  /* A save storage acknowledgement: each remembered human's receipt is now its live one. */
  function acknowledgeSaves() {
    if (savesHeld) { return; }
    for (const [key, held] of savedReceipts) {
      const row = store.get(held.id);
      if (row && row.type === 'NPC_' && key === w.descOf(held.id) + '|' + row.profileId) { held.dump = receiptOf(row); }
    }
  }
  w.holdSaves = function (on) { savesHeld = !!on; if (!savesHeld) { acknowledgeSaves(); } };

  // ------------------------------------------------------------ the world --
  /* Every change form, as the engine keeps it, by id. */
  let store = new Map();
  /* What kind of record each reference's base is: DOOR, CONT, FURN, ACTI, NPC_, BOOK ... */
  const records = new Map();
  records.set(0xf, { type: 'MISC', editorId: 'Gold001' });   // the gold every pack carries, Skyrim.esm's own record
  /* Who holds each container or bench open (not saved: the engine keeps it in memory). */
  let occupant = new Map();
  let made = new Set();          // custom properties made with makeProperty, this process
  let propertyDefinitions = new Map(); // the engine's registered owner/neighbor scripts
  let madeVisible = new Set();   // those of them the owner or the neighbours see
  let madeNeighbors = new Set();
  let online = [];               // actor ids, by user id order
  let users = new Map();         // actor -> user id
  const loggingIn = new Set();  // connected, no actor handed over yet
  let observations = new Map(); // the native observation lease, per observing actor
  let nextUser = 0;
  let nextPlaced = 0xff100000;
  let waiting = [];              // lines on the voice service for /commands
  let craftWorkFor = null;       // the actor inside its own onCraftWork
  let craftOutputFor = null;
  let eatScaleFor = null;        // the actor inside its own onEatItem
  let openBlow = null;           // what a blow takes, inside its own onBlow

  w.record = function (desc, type, extra) {
    const id = w.idOf(desc) >>> 0;
    const previous = records.get(id);
    if ((type === 'ACHR') !== (previous?.type === 'ACHR')) placedActorIds = null;
    records.set(id, Object.assign({ type: type }, extra || {}));
  };
  let castDeclared = false;
  function declareCast(catalogue, races, record) {
    races = races || {};
    catalogue.population.keep.forEach(function (r) {
      record(r[1], 'NPC_', races[r[12]] ? { race: races[r[12]] } : {});
      record(r[0], 'ACHR', { cell: r[2], fields: [{ type: 'NAME', data: { ref: r[1] } }, { type: 'DATA', data: { floats: r[3].concat([0, 0, 0]) } }] });
    });
    Object.keys(catalogue.types).forEach(function (d) { record(d, catalogue.types[d]); });
  }
  w.cast = function (catalogue, races) {
    castDeclared = true;
    declareCast(catalogue, races, w.record);
  };
  w.typeOf = function (id) {
    const row = store.get(id >>> 0);
    if (row && row.type) { return row.type; }
    if (!row || !row.baseDesc) { return ''; }
    let base = 0;
    try { base = w.idOf(row.baseDesc); } catch (e) { return ''; }
    const r = records.get(base >>> 0);
    return r ? r.type : '';
  };
  /* A reference in the world. row: { base, type, cell, pos, angle, inventory, ...custom } */
  w.ref = function (id, row) {
    const r = Object.assign({}, row);
    const out = {
      baseDesc: r.base, worldOrCellDesc: r.cell || '3c:Skyrim.esm', pos: r.pos || [0, 0, 0], angle: r.angle || [0, 0, 0],
      inventory: r.inventory || { entries: [] }, isOpen: false, isDisabled: false
    };
    if (r.type) { out.type = r.type; }
    delete r.base; delete r.cell; delete r.pos; delete r.angle; delete r.inventory; delete r.type;
    store.set(id >>> 0, Object.assign(out, r));
    return id >>> 0;
  };
  /*
    A character, offline until arrive(). row: { profileId, name, cell, pos, ...custom }.
    A finished one carries what a finished character carries; a scenario sets
    the rest.
  */
  w.person = function (id, row) {
    const r = Object.assign({}, row);
    const out = {
      type: 'NPC_', profileId: r.profileId, baseDesc: '7:Skyrim.esm',
      appearance: { name: r.name || 'Somebody', raceId: 0x13746, isFemale: false },
      worldOrCellDesc: r.cell || '3c:Skyrim.esm', pos: r.pos || [0, 0, 0], angle: r.angle || [0, 0, 0],
      isDead: false, isDisabled: false, percentages: { health: 1, magicka: 1, stamina: 1 },
      inventory: r.inventory || { entries: [{ baseId: 0xf, count: 40 }] },
      equipment: { inv: { entries: [] } }
    };
    if (r.finished !== false) {
      // The character block's record (CHAR_PROPERTY, v 1): the progression
      // state, a novice in the half unless the scenario says otherwise.
      const prof = r.prof || 'smith';
      const half = r.half || FIRST_HALF[prof] || null;
      const ranks = {};
      if (half) { ranks[half] = r.rank || 'novice'; }
      // progression.ts: 'The sister half is added at novice the moment half is chosen.'
      const pair = HALVES[prof] || [];
      if (half && pair.length === 2) { ranks[pair[0] === half ? pair[1] : pair[0]] = 'novice'; }
      out.thornswoodChargen = { stage: 'done', at: 1, destination: r.town || 'whiterun' };
      out.thornswoodPurse = 1;   // the forty gold every character is handed once, already in the pack
      out.thornswoodCharacter = Object.assign({ v: 1, cls: r.cls || null, prof: prof, half: half, schools: [],
        ranks: ranks, taught: [], spells: null, tree: {}, points: 0, work: {}, settled: { took: 0, gave: 0 } }, r.character || {});
    }
    delete r.profileId; delete r.name; delete r.cell; delete r.pos; delete r.angle; delete r.inventory;
    delete r.finished; delete r.town; delete r.prof; delete r.half; delete r.rank; delete r.cls; delete r.character;
    store.set(id >>> 0, Object.assign(out, r));
    return id >>> 0;
  };
  w.row = function (id) { return store.get(id >>> 0); };
  w.prop = function (id, key) { const r = store.get(id >>> 0); return r ? copy(r[key]) : undefined; };
  w.count = function (id, baseId) {
    const r = store.get(id >>> 0);
    const e = (r && r.inventory && r.inventory.entries) || [];
    return e.filter(function (x) { return x.baseId === baseId; }).reduce(function (a, x) { return a + x.count; }, 0);
  };
  w.give = function (id, baseId, count, extra) {
    const r = store.get(id >>> 0);
    const e = r.inventory.entries;
    const name = extra && extra.name ? extra.name : '';
    const hit = e.find(function (x) { return x.baseId === baseId && (x.name || '') === name && !x.made; });
    if (hit) { hit.count += count; } else { e.push(Object.assign({ baseId: baseId, count: count }, extra || {})); }
  };
  /*
    Moving: a movement message that is not Standing, which also clears the
    last animation the client sent (ActionListener::OnUpdateMovement).
  */
  w.moveTo = function (id, cell, pos) { const r = store.get(id >>> 0); r.worldOrCellDesc = cell; r.pos = pos.slice(); r.lastAnimEvent = null; };
  /* An animation the client sent for its own character: the engine keeps its name as lastAnimEvent (ActionListener::OnUpdateAnimation). */
  w.animate = function (id, eventName) { const r = store.get(id >>> 0); r.lastAnimEvent = String(eventName); saw(id >>> 0, 'animation', '', String(eventName)); };
  w.online = function () { return online.slice(); };
  w.now = function () { return clock; };

  function near(a, b, reach) {
    const ra = store.get(a), rb = store.get(b);
    if (!ra || !rb || ra.worldOrCellDesc !== rb.worldOrCellDesc) { return false; }
    const d = [0, 1, 2].map(function (i) { return (ra.pos[i] || 0) - (rb.pos[i] || 0); });
    return Math.sqrt(d[0] * d[0] + d[1] * d[1] + d[2] * d[2]) <= reach;
  }

  // -------------------------------------------------------------- mp --
  function customGet(id, k) {
    if (k.indexOf(PRIVATE) !== 0 && !made.has(k)) { throw new Error('Property \'' + k + '\' doesn\'t exist'); }
    const row = store.get(id);
    return row ? copy(row[k]) : undefined;
  }
  function godModeFormId(id, key) {
    // ScampServer::Get/Set use NapiHelper::ExtractUInt32 before the binding.
    // Do not let the general stand-in's coercion conceal a bad new API call.
    if (key === 'isGodMode' && (!Number.isInteger(id) || id < 0 || id > 0xffffffff)) {
      throw new Error('formId must be a uint32 integer');
    }
  }
  // The native observation lease models authority and restoration in the
  // stand-in. The camera rendering itself is exercised by the fork tests.
  function canObserve(owner, target, detached) {
    const a = store.get(owner), b = store.get(target);
    const visible = b && b.thornswoodStaffVisible;
    return owner !== target && target >= 0xff000000 && a && b &&
      a.type === 'NPC_' && b.type === 'NPC_' && a.profileId > 0 && b.profileId > 0 &&
      online.includes(owner) && online.includes(target) && !a.isDead && !b.isDead &&
      !a.isDisabled && !b.isDisabled && !(visible && visible.invisible) &&
      (detached || near(owner, target, 8192));
  }
  const impl = {
    supportsDetachedObservation: function () { return true; },
    isObservationActive: function (owner) { return observations.has(owner); },
    beginObservation: function (owner, target, detached = false) {
      if (observations.has(owner) || observations.size >= 8 || !canObserve(owner, target, detached)) return false;
      const actor = store.get(owner);
      observations.set(owner, { target, detached, ownerLife: runtimeIdentity(owner), targetLife: runtimeIdentity(target),
        cell: actor.worldOrCellDesc, pos: actor.pos.slice(), expires: clock + 3000, closing: false });
      return true;
    },
    renewObservation: function (owner, target) {
      const lease = observations.get(owner), actor = store.get(owner);
      if (!lease || lease.closing || lease.expires <= clock || lease.target !== target ||
          !canObserve(owner, target, lease.detached) || lease.ownerLife !== runtimeIdentity(owner) ||
          lease.targetLife !== runtimeIdentity(target) || lease.cell !== actor.worldOrCellDesc ||
          lease.pos.some(function (value, i) { return value !== actor.pos[i]; })) return false;
      lease.expires = clock + 3000;
      return true;
    },
    endObservation: function (owner) {
      const lease = observations.get(owner);
      if (!lease || lease.closing) return false;
      if (lease.detached && online.includes(owner)) lease.closing = true;
      else observations.delete(owner);
      return true;
    },
    // ScampServer::HasForm: whether the world holds a form, with nothing thrown for one it does not.
    hasForm: function (id) { return store.has(id >>> 0); },
    get: function (id, k) {
      godModeFormId(id, k);
      id = id >>> 0;
      if (k === 'onlinePlayers') { return online.slice(); }
      const row = store.get(id);
      if (BUILT_IN.indexOf(k) < 0) {
        if (!row) { throw new Error('Form with id 0x' + id.toString(16) + ' doesn\'t exist'); }
        return customGet(id, k);
      }
      if (!row) { throw new Error('Form with id 0x' + id.toString(16) + ' doesn\'t exist'); }
      switch (k) {
        case 'locationalData': return { cellOrWorldDesc: row.worldOrCellDesc, pos: copy(row.pos), rot: copy(row.angle) };
        case 'isOnline': return online.indexOf(id) >= 0;
        // IsGodModeBinding / MpActor::IsGodMode: runtime authority, not a
        // persisted custom flag. Reloading an actor cannot inherit the grant.
        case 'isGodMode': return row.godModeRuntime === runtimeIdentity(id) && row.isGodMode === true;
        case 'isOpen': return !!row.isOpen;
        case 'isLocked': return !!row.isLocked;
        case 'lockLatch': return !!row.lockLatch && !!row.teleport;
        case 'craftWork': return craftWorkFor && craftWorkFor.actor === id ? { ms: craftWorkFor.ms } : undefined;
        case 'craftOutput': return craftOutputFor && craftOutputFor.actor === id ? copy(craftOutputFor.out) : undefined;
        case 'blowDamage': return openBlow && openBlow.target === id ? openBlow.damage : undefined;
        case 'eatItemScale': return eatScaleFor && eatScaleFor.actor === id ? eatScaleFor.scale : 1;
        case 'type': return row.type === 'NPC_' ? 'MpActor' : 'MpObjectReference';
        // ValueAddsBinding (#8416): what was written, {} for none.
        case 'valueAdds': return copy(row.valueAdds || {});
        // OwnerBinding::Get (#9080): what was set, null when nothing was.
        case 'owner': return row.owner === undefined ? null : row.owner;
        // HitModsBinding (#9823): what was written, {} for none.
        case 'hitMods': return copy(row.hitMods || {});
        case 'neighbors': case 'actorNeighbors': return online.filter(function (a) { return a !== id && near(a, id, 8192); });
        default: return copy(row[k]);
      }
    },
    set: function (id, k, v) {
      godModeFormId(id, k);
      id = id >>> 0;
      const row = store.get(id);
      if (!row) { throw new Error('Form with id 0x' + id.toString(16) + ' doesn\'t exist'); }
      saw(id, 'set', k, copy(v));
      if (BUILT_IN.indexOf(k) < 0) {
        if (k.indexOf(PRIVATE) !== 0 && !made.has(k)) { throw new Error('Property \'' + k + '\' doesn\'t exist'); }
        row[k] = copy(v);
        return;
      }
      switch (k) {
        case 'isLocked':
          if (typeof v !== 'boolean') { throw new Error('newValue must be boolean'); }
          row[k] = v;
          // The two halves of a load door are one lock (LockHolder).
          if (row.teleport && row.teleport.door && store.has(row.teleport.door >>> 0)) {
            store.get(row.teleport.door >>> 0).isLocked = v;
          }
          return;
        case 'lockLatch':
          if (typeof v !== 'boolean') { throw new Error('newValue must be boolean'); }
          if (v && !row.teleport) { return; }
          row[k] = v;
          return;
        case 'isGodMode':
          // SetGodMode and NapiHelper::ExtractBoolean refuse malformed input
          // and enabling protection on the dead, rather than coercing either.
          if (typeof v !== 'boolean') { throw new Error('isGodMode must be boolean'); }
          if (v && row.isDead) { throw new Error('Cannot protect a dead actor'); }
          row.isGodMode = v; row.godModeRuntime = v ? runtimeIdentity(id) : 0;
          return;
        case 'inventory':
          // InventoryBinding::Set: an object is read whole by
          // Inventory::FromGamemodeJson before the pack is touched; anything
          // else empties the pack.
          row.inventory = v !== null && typeof v === 'object' ? gamemodePack(v) : { entries: [] };
          return;
        case 'locationalData': row.worldOrCellDesc = v.cellOrWorldDesc; row.pos = copy(v.pos); row.angle = copy(v.rot); return;
        case 'craftWork':
          if (!craftWorkFor || craftWorkFor.actor !== id) { fault('craftWork set on ' + id.toString(16) + ' outside its own onCraftWork'); return; }
          if (!(v && v.ms >= 0)) { throw new Error('craftWork.ms'); }
          craftWorkFor.ms = v.ms; return;
        case 'craftOutput':
          if (!craftOutputFor || craftOutputFor.actor !== id) { fault('craftOutput set on ' + id.toString(16) + ' outside its own onCraft'); return; }
          // CraftOutputBinding::Set: baseId, count and name each stay what they were when left out; a null name names none.
          if (v && v.baseId !== undefined) { craftOutputFor.out.baseId = v.baseId >>> 0; }
          if (v && v.count !== undefined) { craftOutputFor.out.count = v.count >>> 0; }
          if (v && v.name === null) { delete craftOutputFor.out.name; } else if (v && v.name !== undefined) { craftOutputFor.out.name = String(v.name); }
          return;
        case 'blowDamage':
          // BlowDamageBinding (#10527, #10530): only inside its own onBlow, a finite number of 0 or more.
          if (!openBlow || openBlow.target !== id) { fault('blowDamage set on ' + id.toString(16) + ' outside its own onBlow'); return; }
          if (typeof v !== 'number' || !isFinite(v) || v < 0) { throw new Error('blowDamage'); }
          openBlow.damage = v; return;
        case 'eatItemScale': {
          // EatItemScaleBinding: outside its own onEatItem the engine warns and does nothing.
          if (!eatScaleFor || eatScaleFor.actor !== id) { fault('eatItemScale set on ' + id.toString(16) + ' outside its own onEatItem'); return; }
          if (typeof v !== 'number') { throw new Error('eatItemScale'); }
          eatScaleFor.scale = isNaN(v) || v < 0 ? 0 : (v > 1 ? 1 : v);   // EatItemEvent::SetEffectScale
          return;
        }
        case 'valueAdds': {
          // ValueAddsBinding::Set (#8416): an object of value names to
          // finite numbers, written whole; a name the engine does not have
          // (ActorCombatValues::FromName) or a number that is not finite is
          // refused with a throw and nothing is taken; a 0 is left out.
          if (!v || typeof v !== 'object' || Array.isArray(v)) { throw new Error('valueAdds must be an object'); }
          const out = {};
          const refused = [];
          for (const name of Object.keys(v)) {
            const n = v[name];
            if (!/^[A-Za-z][A-Za-z0-9_]*$/.test(name) || /^none$/i.test(name) || typeof n !== 'number' || !isFinite(n)) { refused.push(name); continue; }
            if (n !== 0) { out[name] = n; }
          }
          if (refused.length) { throw new Error('valueAdds: not a value the engine has, or not a finite number: ' + refused.join(', ')); }
          row.valueAdds = out;
          return;
        }
        case 'owner':
          // OwnerBinding::Set (#9080): null or undefined gives the load
          // order's owner back; anything else is read as a uint32
          // (NapiHelper::ExtractUInt32), which refuses what is not a number.
          if (v === null || v === undefined) { delete row.owner; return; }
          if (typeof v !== 'number' || !Number.isInteger(v) || v < 0 || v > 0xffffffff) { throw new Error('newValue must be a uint32 integer'); }
          row.owner = v >>> 0;
          return;
        case 'hitMods': {
          // HitModsBinding::Set (#9823, HitMods::FromNames): an object of
          // these names to numbers, written whole; another name, a number
          // that is not finite or one under 0 is refused with a throw, and
          // the actor keeps what it had.
          if (!v || typeof v !== 'object' || Array.isArray(v)) { throw new Error('hitMods must be an object'); }
          const NAMES = ['sneakAttackMult', 'daggerSneakAttackMult', 'heavySetIncomingMult', 'blockStopsShots',
            'afterBlockMult', 'afterBlockSeconds', 'swordCriticalChance', 'bluntArmourMult', 'bowArmourMult'];
          const out = {};
          for (const name of Object.keys(v)) {
            const n = v[name];
            if (NAMES.indexOf(name) < 0 || typeof n !== 'number' || !isFinite(n) || n < 0) {
              throw new Error('hitMods: not a name the engine has, or not a finite number of 0 or more: ' + name);
            }
            out[name] = n;
          }
          row.hitMods = out;
          return;
        }
        // IsOpenBinding::Set -> MpObjectReference::SetOpen.
        case 'isOpen':
          if (typeof v !== 'boolean') { throw new Error('newValue must be boolean'); }
          row.isOpen = v;
          return;
        case 'isOnline': case 'onlinePlayers': case 'type': case 'neighbors': case 'actorNeighbors':
          throw new Error('Property \'' + k + '\' is read-only');
        case 'percentages': {
          // PercentagesBinding::Set -> MpActor::NetSetPercentages: a write that
          // takes health to nothing asks onDying first (fork #101), and one it
          // lets through is SetPercentages' Kill, with nobody named.
          const p = Object.assign({ health: 1, magicka: 1, stamina: 1 }, row.percentages || {}, copy(v));
          if (!(p.health > 0) && !row.isDead) { toNothing(id, p, 0); return; }
          row.percentages = p;
          return;
        }
        case 'isDead':
          // MpActor::SetIsDead(false) goes through Respawn, so onRespawn may
          // refuse it, and it stands up where it lies (kShouldTeleport).
          if (!v && row.isDead) { w.respawn(id, true); return; }
          row.isDead = !!v;
          return;
        default: row[k] = copy(v);
      }
    },
    makeProperty: function (name, options) {
      if (made.has(name)) { throw new Error('Property \'' + name + '\' already exists'); }
      if (!options || typeof options.isVisibleByOwner !== 'boolean' || typeof options.isVisibleByNeighbors !== 'boolean' ||
          typeof options.updateOwner !== 'string' || typeof options.updateNeighbor !== 'string') {
        throw new Error('makeProperty ' + name + ': options are not what the engine takes');
      }
      made.add(name);
      propertyDefinitions.set(name, copy(options));
      if (options.isVisibleByOwner || options.isVisibleByNeighbors) { madeVisible.add(name); }
      if (options.isVisibleByNeighbors) { madeNeighbors.add(name); }
    },
    makeEventSource: function () { },
    getDescFromId: function (id) { return w.descOf(id); },
    // LoadOrder::FindByFileName compares the plugin's name letter for letter, so a
    // descriptor somebody lower-cased names nothing here either.
    getIdFromDesc: function (d) {
      const file = String(d).split(':').slice(1).join(':');
      if (file && !SLOTS.some(function (x) { return x.file === file; })) { throw new Error(file + ' not found in loaded files'); }
      return w.idOf(d);
    },
    // StableIds over an inventory (#6245): an id a plugin owns as its
    // descriptor and back. A brewed bottle's id stays the number it is,
    // since this world has one load order and nothing to work it out again.
    encodeInventory: function (inv) {
      const out = copy(inv);
      (out.entries || []).forEach(function (e) {
        ['baseId', 'enchantmentId', 'poisonId'].forEach(function (k) {
          const n = e[k];
          if (typeof n === 'number' && n > 0 && (n >>> 0) < 0xff000000) { e[k] = w.descOf(n); }
        });
      });
      return out;
    },
    decodeInventory: function (inv) {
      const out = copy(inv);
      (out.entries || []).forEach(function (e) {
        ['baseId', 'enchantmentId', 'poisonId'].forEach(function (k) {
          if (typeof e[k] === 'string') { e[k] = w.idOf(e[k]); }
        });
      });
      return out;
    },
    getEspmLoadOrder: function () { return SLOTS.map(function (s) { return s.file; }); },
    lookupEspmRecordById: function (id) { return lookupRecord(id >>> 0); },
    getServerSettings: function () { return JSON.parse(fs.readFileSync(path.join(dir, 'server-settings.json'), 'utf8')); },
    writeFileWhole: function (f, text) { fs.writeFileSync(f, text); },
    getRealmClock: gameClock.get,
    setRealmClock: gameClock.set,
    /*
      The placed cast (WorldState PrepareNpcLoad, LoadNpcBatch, GetLoadedNpcIds):
      every ACHR record a harness declared, by id, made into an actor the first
      time a batch reaches it, from its record: its base, its cell (w.record's
      cell), its place and turn (the DATA field). The engine skips the human's
      own reference (14:Skyrim.esm) and any excluded placement.
    */
    prepareNpcLoad: function () { return placedCast().length; },
    loadNpcBatch: function (cursor, limit) {
      if (!Number.isInteger(cursor) || cursor < 0 || !Number.isInteger(limit) || limit < 1 || limit > 128) {
        throw new Error('NPC batch requires an unsigned integer cursor and limit from 1 to 128');
      }
      const ids = placedCast();
      if (cursor > ids.length) { throw new Error('NPC batch cursor exceeds the placed cast'); }
      const end = cursor + Math.min(limit, ids.length - cursor);
      const out = [];
      for (let i = cursor; i < end; i++) {
        if (npcExcluded.has(ids[i]) || ids[i] === 0x14) { continue; }
        if (loadPlaced(ids[i])) { out.push(ids[i]); }
      }
      return { nextCursor: end, total: ids.length, actorIds: out };
    },
    setNamesKnownOnly: function (on) {
      if (typeof on !== 'boolean') { throw new Error('on must be a boolean'); }
      w.names.onlyKnown = on;
    },
    setKnownNames: function (listener, ids) {
      if (!Array.isArray(ids)) { throw new Error('Known names must be an array of form ids'); }
      if (ids.length > 1000) { throw new Error('Too many known names'); }
      w.names.known.set(listener >>> 0, new Set(ids.map(function (id) { return id >>> 0; })));
    },
    getLoadedNpcIds: function () {
      const out = [];
      for (const [id, row] of store) { if (row.type === 'NPC_' && !(row.profileId >= 0) && online.indexOf(id) < 0) { out.push(id); } }
      return out.sort(function (a, b) { return a - b; });
    },
    setNpcPlacementExclusions: function (ids) {
      if (!Array.isArray(ids)) { throw new Error('NPC exclusions must be an array'); }
      ids.forEach(function (id) {
        const r = records.get(id >>> 0);
        if (!r || r.type !== 'ACHR') { throw new Error('An NPC exclusion must name an ACHR record'); }
        if (npcServerMade.has(id >>> 0)) { throw new Error('A server-made NPC placement cannot be excluded'); }
      });
      npcExcluded = new Set(ids.map(function (id) { return id >>> 0; }));
      npcExcluded.forEach(function (id) { const row = store.get(id); if (row) { row.serverControlled = true; row.isDisabled = true; } });
    },
    // WorldState::SetServerMadeNpcPlacements (#8886): the whole list is checked
    // before it replaces the last one; each id names a placed NPC from the
    // plugins, not the human's own reference and not excluded. A stand-in holds
    // only the records its harness declared, while the real server holds every
    // plugin's, so an id it was never given is a placement outside this world
    // and is taken; a declared record that is not a placed NPC is refused.
    setServerMadeNpcPlacements: function (ids) {
      if (!Array.isArray(ids)) { throw new Error('Server-made NPC placements must be an array'); }
      if (ids.length > 20000) { throw new Error('Too many server-made NPC placements'); }
      ids.forEach(function (id) {
        if (!Number.isInteger(id) || id <= 0 || id >= 0xff000000 || id === 0x14) { throw new Error('A server-made NPC placement must name a placed NPC'); }
        const r = records.get(id >>> 0);
        if (r && r.type !== 'ACHR') { throw new Error('A server-made NPC placement must name a placed NPC'); }
        if (npcExcluded.has(id >>> 0)) { throw new Error('An excluded NPC placement cannot be server-made'); }
      });
      npcServerMade = new Set(ids.map(function (id) { return id >>> 0; }));
    },
    setNpcServerControlled: function (id, on) {
      if (typeof on !== 'boolean') { throw new Error('controlled must be boolean'); }
      actorRow(id).serverControlled = on;
    },
    setNpcDifficultyTier: function (id, tier) {
      if (!Number.isInteger(tier) || tier < 0 || tier > 5) { throw new Error('tier must be an integer from 0 to 5'); }
      actorRow(id).difficultyTier = tier;
    },
    // MpActor::SetNpcCombatStats: a server owned NPC's only, null for its own.
    setNpcCombatStats: function (id, json) {
      const row = actorRow(id);
      if (!row.serverControlled || row.profileId >= 0) { throw new Error('Combat stats require a server owned NPC'); }
      const stats = json === null || json === undefined ? null : JSON.parse(json);
      for (const k of ['healthMultiplier', 'damageMultiplier']) {
        if (stats && stats[k] !== undefined && !(stats[k] >= 0.1 && stats[k] <= 100)) { throw new Error(k + ' must be 0.1 to 100'); }
      }
      row.npcCombatStats = stats;
    },
    // MpActor::SetRisen (Thornswood #10494).
    setRisen: function (id, on) {
      if (typeof on !== 'boolean') { throw new Error('risen must be boolean'); }
      actorRow(id).risen = on;
    },
    // MpActor::UpdateServerMovement: no faster than the NPC's run (#7312);
    // above its walk the games are sent a run.
    updateNpcMovement: function (id, pos, angle, speed) {
      if (!(speed >= 0)) { throw new Error('speed must be finite and not negative'); }
      const row = actorRow(id);
      if (speed > npcSpeeds(row).run) { throw new Error('NPC movement faster than its run'); }
      row.pos = [pos[0], pos[1], pos[2]]; row.angle = [angle[0], angle[1], angle[2]];
      row.speed = speed; row.running = speed > npcSpeeds(row).walk;
    },
    sheatheNpcWeapon: function (id) {
      const row = actorRow(id);
      if (!row.serverControlled || row.isDead || row.isDisabled) { throw new Error('Sheathing a weapon requires a living server NPC'); }
      row.isWeapDrawn = false;
    },
    stopNpcMovement: function (id) { actorRow(id); },
    getNavmeshRecords: function () { return []; },
    getFactionReactions: function (list) { if (!Array.isArray(list)) { throw new Error('factionIds must be an array'); } return []; },
    // The engine reads the table whole (AttackTimings::Replace) and throws on
    // anything but an object of projects.
    setAttackTimings: function (text) {
      const parsed = JSON.parse(text);
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) { throw new Error('Attack timings must be an object of projects'); }
      attackTimings = parsed;
    },
    getLoadedFormCount: function () { return store.size; },
    getActorRuntimeIdentity: function (id) { actorRow(id); return String(runtimeIdentity(id >>> 0)); },
    // Full change-form list, including explicitly stored inherited entries.
    getActorLearnedSpells: function (id) { return (actorRow(inventoryActorId(id)).learnedSpells || []).slice(); },
    getNpcAIState: function (id) {
      const row = actorRow(id);
      const ai = (records.get(baseOf(row)) || {}).ai || [0, 4];
      return {
        profileId: typeof row.profileId === 'number' ? row.profileId : -1, pos: row.pos.slice(), rot: row.angle.slice(),
        cellOrWorld: w.idOf(row.worldOrCellDesc), isDead: !!row.isDead, isDisabled: !!row.isDisabled,
        isHuman: row.profileId >= 0, isConnected: online.indexOf(id >>> 0) >= 0, isServerControlled: !!row.serverControlled,
        // ScampServer::GetNpcAIState exposes these authored NPC safety flags.
        isEssential: row.isEssential === true, isProtected: row.isProtected === true, isUnique: row.isUnique === true,
        lifeGeneration: Number(row._skympNpcLifeGeneration) || 0, runtimeLifeIdentity: String(runtimeIdentity(id >>> 0)),
        difficultyTier: row.difficultyTier || 0, aggression: ai[0], confidence: ai[1],
        // ScampServer::GetNpcAIState: warn, warn or attack, attack; all 0 when off (#6493).
        aggroRadius: ((records.get(baseOf(row)) || {}).aggroRadius || [0, 0, 0]).slice(),
        meleeReach: 0, meleeAllowance: 16, canSwim: false, canFly: false, immobile: false, combatTarget: 0, factions: [],
        // MpActor::GetServerMovementSpeeds, NPCs only (#7312).
        walkSpeed: row.profileId >= 0 ? undefined : npcSpeeds(row).walk,
        runSpeed: row.profileId >= 0 ? undefined : npcSpeeds(row).run
      };
    },
    /* PrivateEconomyLedger.h: the marker once, then the ledger replaced whole, in privDir. */
    writePrivateEconomyLedger: function (name, bytes) {
      name = String(name); bytes = String(bytes);
      if (name !== 'merchant' && name !== 'dungeon-rewards') { throw new Error('Unknown private economy ledger'); }
      const settings = JSON.parse(fs.readFileSync(path.join(dir, 'server-settings.json'), 'utf8'));
      const priv = path.resolve(dir, settings.privDir || 'private');
      fs.mkdirSync(priv, { recursive: true });
      const marker = path.join(priv, name + '-ledger.initialized');
      // Once: made only where there is none, in one step.
      try { fs.writeFileSync(marker, '1', { flag: 'wx' }); } catch (e) { if (e.code !== 'EEXIST') { throw e; } }
      fs.writeFileSync(path.join(priv, name + '-ledger.json.tmp'), bytes);
      fs.renameSync(path.join(priv, name + '-ledger.json.tmp'), path.join(priv, name + '-ledger.json'));
      return true;
    },
    /*
      Inventory transactions (ScampServer.cpp ValidateInventoryTransaction,
      CompareAndSetInventoryImpl, GetInventoryReceipt, GetSavedInventoryReceipt;
      MpObjectReference::CompareAndSetInventory; WorldState's saved receipts).
      A human's receipt is its _inventoryReceipt field, "null" until the first
      transaction, then {actor, profile, sequence}. The saved receipt is the
      one the last save storage acknowledgement carried: remembered from the
      live one the first time it is asked for, moved on at each save (w.run),
      and forgotten when the server starts over. w.holdSaves(true) keeps the
      save storage from acknowledging anything, as a slow database would.
    */
    validateInventoryTransaction: function (snapshot) { checkTransactionInventory(inventorySnapshot(snapshot)); return true; },
    compareAndSetInventory: function (id, expected, receipt, next, sequence, profile) {
      return compareAndSet(id, expected, receipt, next, sequence, profile, null);
    },
    compareAndSetInventoryAndProperty: function (id, expected, receipt, next, sequence, profile, property) {
      if (!property || typeof property !== 'object') { throw new Error('property must be an object'); }
      return compareAndSet(id, expected, receipt, next, sequence, profile, property);
    },
    /*
      ScampServer.cpp SetInventoriesTogether, MpObjectReference::
      SetInventoriesTogether (#5814): two forms' whole inventories, as set
      writes each, or neither. Every entry needs a base id and a whole count
      from 1 to 4294967295 (CheckInventoryNumbers), else it throws with
      neither set; one form given twice throws too.
    */
    setInventoriesTogether: function (a, packA, b, packB) {
      a = inventoryActorId(a); b = inventoryActorId(b);
      if (a === b) { throw new Error('setInventoriesTogether needs two forms'); }
      [a, b].forEach(function (id) {
        if (!store.get(id)) { throw new Error('setInventoriesTogether - form ' + id + ' is not an object reference'); }
      });
      [packA, packB].forEach(gamemodePack);
      impl.set(a, 'inventory', packA);
      impl.set(b, 'inventory', packB);
      return true;
    },
    /* ScampServer.cpp CompareAndSetActorProperty, MpActor::CompareAndSetActorProperty: one hidden property, no inventory. */
    compareAndSetActorProperty: function (id, profile, property) {
      id = inventoryActorId(id);
      const runtimeAtEntry = runtimeIdentity(id);
      if (!Number.isInteger(profile) || profile <= 0 || profile > 2147483647) { throw new Error('Actor profile must be a positive int32 integer'); }
      if (!property || typeof property !== 'object') { throw new Error('property must be an object'); }
      const runtime = property.expectedRuntimeIdentity;
      if (typeof runtime !== 'string' || !/^[1-9][0-9]{0,19}$/.test(runtime)) { throw new Error('Invalid actor runtime identity'); }
      if (typeof property.name !== 'string' || !property.name || property.name.length > 128) { throw new Error('property.name'); }
      if (!Number.isInteger(property.expectedLifeGeneration) || property.expectedLifeGeneration < 0) { throw new Error('Actor lifeGeneration must be a nonnegative safe integer'); }
      if (property.name[0] === '_' || BUILT_IN.indexOf(property.name) >= 0 || !made.has(property.name) || madeVisible.has(property.name)) {
        throw new Error('Actor metadata requires a registered hidden custom property');
      }
      const row = actorRow(id);
      if (runtimeIdentity(id) !== runtimeAtEntry) { return false; }
      if (!(profile > 0) || row.profileId !== profile || runtime !== String(runtimeIdentity(id))) { return false; }
      if (property.expectedLifeGeneration !== (Number(row._skympNpcLifeGeneration) || 0)) { return false; }
      const now = row[property.name] === undefined ? null : row[property.name];
      if (!sameInventory(now, property.expected === undefined ? null : property.expected)) { return false; }
      row[property.name] = copy(property.replacement);
      saw(id, 'set', property.name, copy(property.replacement));
      return true;
    },
    // #6738: one actor snapshot commits progression and active learned spells.
    compareAndSetActorPropertyAndSpells: function (id, profile, property) {
      id = inventoryActorId(id);
      const runtimeAtEntry = runtimeIdentity(id);
      if (!Number.isInteger(profile) || profile <= 0 || profile > 2147483647) throw new Error('Actor profile must be positive int32');
      if (!property || typeof property !== 'object') throw new Error('property must be an object');
      const name = property.name, runtime = property.expectedRuntimeIdentity, life = property.expectedLifeGeneration;
      const expected = copy(property.expected === undefined ? null : property.expected), replacement = copy(property.replacement);
      function spells(value) {
        if (!Array.isArray(value) || value.length > 4096) throw new Error('Invalid spell array');
        const list = value.slice();
        for (const spell of list) {
          const record = Number.isInteger(spell) && spell > 0 && spell < 0xff000000 ? records.get(spell) : null;
          if (!record || record.type !== 'SPEL' || list.indexOf(spell) !== list.lastIndexOf(spell)) throw new Error('Invalid spell form');
        }
        return list.sort((a, b) => a - b);
      }
      const before = spells(property.expectedSpells), next = spells(property.replacementSpells);
      if (typeof name !== 'string' || !name || name.length > 128 || name[0] === '_' || BUILT_IN.includes(name) ||
          !made.has(name) || madeNeighbors.has(name)) throw new Error('Progression needs a registered non-neighbor custom property');
      if (typeof runtime !== 'string' || !/^[1-9][0-9]{0,19}$/.test(runtime) || !Number.isSafeInteger(life) || life < 0)
        throw new Error('Invalid actor identity');
      if (Buffer.byteLength(JSON.stringify(expected)) > 1048576 || Buffer.byteLength(JSON.stringify(replacement)) > 1048576)
        throw new Error('Character property is too large');
      const row = actorRow(id);
      if (runtimeIdentity(id) !== runtimeAtEntry || row.profileId !== profile || runtime !== String(runtimeIdentity(id)) ||
          life !== (Number(row._skympNpcLifeGeneration) || 0) ||
          !sameInventory(row[name] === undefined ? null : row[name], expected) ||
          JSON.stringify((row.learnedSpells || []).slice().sort((a, b) => a - b)) !== JSON.stringify(before)) return false;
      row[name] = replacement;
      row.learnedSpells = next;
      row._skympAuthoritativeSpells = true;
      saw(id, 'set', name, copy(replacement));
      saw(id, 'spells', 'replace', next.slice());
      return true;
    },
    getInventoryReceipt: function (id) {
      const row = actorRow(inventoryActorId(id));
      if (!(row.profileId > 0)) { throw new Error('Inventory receipts require a human profile'); }
      return receiptOf(row);
    },
    getSavedInventoryReceipt: function (id) {
      id = inventoryActorId(id);
      const row = actorRow(id);
      if (!(row.profileId > 0)) { throw new Error('Inventory receipts require a human profile'); }
      const key = w.descOf(id) + '|' + row.profileId;
      const held = savedReceipts.get(key);
      if (!held || held.id !== id) { savedReceipts.set(key, { id: id, dump: receiptOf(row) }); }
      return savedReceipts.get(key).dump;
    },
    getUserByActor: function (a) { return users.has(a >>> 0) && online.indexOf(a >>> 0) >= 0 ? users.get(a >>> 0) : -1; },
    getUserActor: function (u) { for (const [a, uu] of users) { if (uu === u && online.indexOf(a) >= 0) { return a; } } return 0; },
    getUserGuid: function (u) { return 'guid-' + u; },
    isConnected: function (u) { return loggingIn.has(u) || impl.getUserActor(u) !== 0; },
    getActorsByProfileId: function (pid) {
      const out = [];
      for (const [id, row] of store) { if (row.type === 'NPC_' && row.profileId === pid) { out.push(id); } }
      return out;
    },
    getActorPos: function (a) { const r = store.get(a >>> 0); return r ? copy(r.pos) : [0, 0, 0]; },
    getActorCellOrWorld: function (a) { const r = store.get(a >>> 0); return r ? r.worldOrCellDesc : ''; },
    getActorName: function (a) { const r = store.get(a >>> 0); return r && r.appearance ? r.appearance.name : ''; },
    // ScampServer::GetAllForms: the forms of one file (0xff: the ones the server made), as a Uint32Array.
    getAllForms: function (modIndex) {
      return Uint32Array.from(Array.from(store.keys()).filter(function (id) { return id >>> 24 === modIndex; }));
    },
    getNeighborsByPosition: function (cell, pos) {
      /*
        What WorldState::GetNeighborsByPosition hands back: the forms around
        the position, the placed references of the cell with them (the fork's
        LoadCellsTest asks an empty cell and gets its references), and the
        people online there. A chest, a forge or a loom a harness placed with
        w.ref is one of them (#4578). The NPCs of the placed cast are not
        given here.
      */
      const out = online.filter(function (a) { const r = store.get(a); return r && r.worldOrCellDesc === cell; });
      for (const [rid, r] of store) {
        if (r && r.type !== 'NPC_' && r.worldOrCellDesc === cell && out.indexOf(rid) < 0) { out.push(rid); }
      }
      return out;
    },
    // WorldState::PutRoomsBack refuses while somebody is near. It keeps the rooms asked for: no script runs here.
    putRoomsBack: function (rooms, quests) {
      const near = online.find(function (a) { const r = store.get(a); return r && rooms.indexOf(String(r.worldOrCellDesc).toLowerCase()) >= 0; });
      if (near) { throw new Error('Somebody is near ' + near.toString(16) + ', so its room is not put back'); }
      saw(0, 'putRoomsBack', '', rooms.slice());
      (quests || []).forEach(function (q) { saw(0, 'questPutBack', '', q); delete stagesDone[w.idOf(q)]; });
      return rooms.length;
    },
    setRaceMenuOpen: function (a, open) { saw(a >>> 0, 'raceMenu', '', !!open); },
    sendCustomPacket: function (u, text) { saw(impl.getUserActor(u), 'packet', '', String(text)); },
    // The package's natives over a load order with no records: empty catalogs, and sets that keep nothing.
    getSpellDamageCatalog: function () { return []; },
    setSpellDamageOverrides: function () { return undefined; },
    getEquipmentBaseCatalog: function () { return []; },
    setEquipmentBaseOverrides: function () { return undefined; },
    getCraftingEditorCatalog: function () { return JSON.stringify({ rows: [], choices: [] }); },
    setCraftingEditorOverrides: function () { return undefined; },
    findFormsByPropertyValue: function (k, v) {
      const out = [];
      for (const [id, row] of store) { if (JSON.stringify(row[k]) === JSON.stringify(v)) { out.push(id); } }
      return out;
    },
    place: function (baseId) {
      const desc = w.descOf(baseId);
      if (!records.get(baseId >>> 0)) { throw new Error('place: no record ' + desc); }
      const id = nextPlaced++;
      /* ScampServer::Place: an NPC_ record becomes an actor (MpActor), anything else a reference of the record's type. */
      const rec = records.get(baseId >>> 0);
      if (rec.type === 'NPC_') { w.ref(id, { base: desc, type: 'NPC_', profileId: -1, isDead: false }); }
      else { w.ref(id, { base: desc, type: rec.type }); }
      saw(id, 'placed', desc, null);
      return id;
    },
    kick: function (u) { const a = impl.getUserActor(u); if (a) { w.leave(a); saw(a, 'kicked', '', null); } },
    // A blow's own balance and a wound somebody else opened (skymp 511,
    // #9823): ScampServer::StaggerNpc, StandStill and DamageActor, which
    // hurts as `by`'s doing and answers whether there was anybody to hurt.
    staggerNpc: function (id) { const row = store.get(id >>> 0); if (!row || row.isDead || row.profileId > 0) { return false; } saw(id >>> 0, 'stagger', '', true); return true; },
    setEnabled: function (id, on) { const row = store.get(id >>> 0); if (row) { row.isDisabled = !on; } saw(id >>> 0, 'enabled', '', !!on); },
    standStill: function (id) { saw(id >>> 0, 'stand still', '', true); },
    damageActor: function (id, points, by) {
      const row = store.get(id >>> 0);
      if (!row || row.isDead) { return false; }
      w.hurtBy(id, Math.max(0, Number(points) || 0), by);
      return true;
    },
    callPapyrusFunction: function (kind, cls, fn, self, args) { return papyrus(kind, cls, fn, self, args || []); },
    clear: function () { },
    getLocalizedString: function (s) { return String(s); }
  };

  const stagesDone = {};   // a quest's stages that are done, by its id: { stage: true }
  function selfId(self) { return self && self.desc !== undefined ? w.idOf(self.desc) : 0; }
  function papyrus(kind, cls, fn, self, args) {
    const key = kind + ' ' + cls + '.' + fn;
    if (key === 'global Debug.Notification') { w.notified.push(String(args[0])); return undefined; }
    const id = selfId(self);
    const row = store.get(id);
    // A quest's stages, which putRoomsBack takes back with it (PapyrusQuest.cpp).
    if (key === 'method Quest.IsStageDone') { return !!(stagesDone[id] || {})[args[0]]; }
    if (key === 'method Quest.SetStage') { (stagesDone[id] = stagesDone[id] || {})[args[0]] = true; return true; }
    if (kind === 'method' && cls === 'ObjectReference' && row) {
      // The press alone, which nothing here answers: no script runs.
      switch (fn) {
        case 'SetAngle': row.angle = [Number(args[0]), Number(args[1]), Number(args[2])]; return undefined;
        case 'SetPosition': row.pos = [Number(args[0]), Number(args[1]), Number(args[2])]; return undefined;
        case 'MoveTo': {
          const to = store.get(selfId(args[0]));
          if (!to) { return undefined; }
          row.worldOrCellDesc = to.worldOrCellDesc;
          row.pos = [to.pos[0] + Number(args[1] || 0), to.pos[1] + Number(args[2] || 0), to.pos[2] + Number(args[3] || 0)];
          return undefined;
        }
        // MpObjectReference::SetDisplayName keeps the name on the change form, and every listener is told.
        case 'SetDisplayName': row.displayName = String(args[0]); saw(id, 'set', 'displayName', String(args[0])); return undefined;
        // MpObjectReference::GetLockLevel and SetLockLevel: one level for both halves of a load door.
        case 'GetLockLevel': return Number(row.lockLevel) || 0;
        case 'SetLockLevel': row.lockLevel = Number(args[0]); if (row.teleport && store.has(row.teleport.door >>> 0)) { store.get(row.teleport.door >>> 0).lockLevel = row.lockLevel; } return undefined;
        case 'Disable': row.isDisabled = true; return undefined;
        case 'Enable': row.isDisabled = false; return undefined;
        case 'Delete': store.delete(id); return undefined;
        // PapyrusObjectReference::Activate presses it for that actor, through onActivate again.
        case 'Activate': saw(id, 'pressedByScript', '', selfId(args[0])); w.activate(id, selfId(args[0])); return undefined;
        case 'GetPositionX': return row.pos[0];
        case 'GetPositionY': return row.pos[1];
        case 'GetPositionZ': return row.pos[2];
      }
    }
    // Actor.DamageActorValue (MpActor::DamageActorValue): the value over the
    // actor's most, off its percentage. Health is modeled; the most is the
    // row's maxHealth, 100 unless the scenario says (a level 1 character's).
    if (key === 'method Actor.DamageActorValue' && row) {
      if (String(args[0]).toLowerCase() === 'health') { w.hurtBy(id, Math.abs(Number(args[1]) || 0), 0); return undefined; }
    }
    // The spell list (PapyrusActor AddSpell, RemoveSpell, GetSpellCount,
    // GetNthSpell): the change form's learnedSpells, by global id. Only a SPEL
    // record is added or taken off; a form no plugin has answers false.
    if (kind === 'method' && cls === 'Actor' && row && row.type === 'NPC_' &&
        (fn === 'AddSpell' || fn === 'RemoveSpell' || fn === 'GetSpellCount' || fn === 'GetNthSpell')) {
      const list = row.learnedSpells = row.learnedSpells || [];
      // PapyrusActor.cpp filters entries inherited from NPC_/RACE even when
      // explicitly stored. This is intentionally not the full CAS snapshot.
      const inherited = row.inheritedSpells || [];
      const enumerable = list.filter(spell => !inherited.includes(spell));
      if (fn === 'GetSpellCount') { return enumerable.length; }
      if (fn === 'GetNthSpell') {
        const n = Number(args[0]);
        return n >= 0 && n < enumerable.length ? { type: 'espm', desc: w.descOf(enumerable[n]) } : undefined;
      }
      let spell = 0;
      try { spell = args[0] && args[0].desc !== undefined ? w.idOf(args[0].desc) : 0; } catch (e) { spell = 0; }
      const rec = spell ? records.get(spell) : null;
      if (!rec || rec.type !== 'SPEL') { return false; }
      const at = list.indexOf(spell);
      if (fn === 'AddSpell') { if (at !== -1 || inherited.includes(spell)) { return false; } list.push(spell); saw(id, 'spell', w.descOf(spell), true); return true; }
      if (at === -1 || inherited.includes(spell)) { return false; }
      list.splice(at, 1); saw(id, 'spell', w.descOf(spell), false); return true;
    }
    // Actor.GetRace: a person's race from their appearance, anyone else's from their base record's (w.record's race).
    if (key === 'method Actor.GetRace' && row && row.type === 'NPC_') {
      const race = row.appearance && row.appearance.raceId ? w.descOf(row.appearance.raceId) : (records.get(baseOf(row)) || {}).race;
      return race ? { type: 'espm', desc: race } : undefined;
    }
    unmodeled('papyrus ' + key);
    return undefined;
  }

  /*
    The server object has the engine's methods and nothing else, so asking it
    for any other name gives undefined and calling that throws, as it does
    live. The gamemode wraps most calls in a try, which hides exactly that
    (#4522: eight ticks called mp.getOnlinePlayers, which no engine has), so
    every name asked for that the engine does not have is counted in
    w.missing, apart from the event handlers the gamemode sets on it.
  */
  function makeMp() {
    const mp = standInEngine(Object.assign({}, impl), { quiet: function (name) { unmodeled('mp.' + name); } });
    // ScampServer returns the same parsed settings object until the process restarts.
    let settings;
    mp.getServerSettings = function () { return settings || (settings = impl.getServerSettings()); };
    return new Proxy(mp, {
      get: function (o, k) {
        if (typeof k === 'string' && !(k in o) && !/^on[A-Z:]/.test(k)) { w.missing[k] = (w.missing[k] || 0) + 1; }
        return o[k];
      }
    });
  }

  // ---------------------------------------------- the voice service --
  /*
    POST /say-targeted, as voice-server.js answers it (#8797): the line goes
    to the chat of every connection of that profile, here someone in the
    world, and is heard; accepted once written, no_matching_connection when
    the profile has none. A notice ({ stream, seq }) at or below the newest
    seq accepted for that profile and stream is answered accepted and not
    written again.
  */
  const noticesTold = new Map();
  function targeted(body) {
    let b;
    try { b = JSON.parse(body); } catch (e) { return 'unconfirmed'; }
    const pid = Number(b.profileId);
    const n = b.notice && typeof b.notice.stream === 'string' && Number.isSafeInteger(b.notice.seq) ? b.notice : null;
    const key = n ? pid + '\n' + n.stream : '';
    if (n && noticesTold.has(key) && noticesTold.get(key) >= n.seq) { return 'accepted'; }
    const connected = online.some(function (a) { const row = store.get(a >>> 0); return !!row && row.profileId === pid; });
    if (!connected) { return 'no_matching_connection'; }
    w.said.push({ profileId: pid, text: String(b.text) });
    if (n) { noticesTold.set(key, n.seq); }
    return 'accepted';
  }
  function answer(cb, result) { if (typeof cb === 'function') { answerWith(cb, { result: result }); } }
  function answerWith(cb, doc) {
    const h = {};
    const res = { statusCode: 200, headers: {}, on: function (ev, fn) { h[ev] = fn; return res; }, setEncoding: function () { }, resume: function () { } };
    cb(res);
    if (h.data) { h.data(JSON.stringify(doc)); }
    if (h.end) { h.end(); }
  }
  function fakeHttp() {
    // request(options, cb), and request(url, options, cb), whose options say the method.
    function request(o, cb, last) {
      if (typeof o === 'string') { o = new URL(o); }
      if (typeof last === 'function') { o = { hostname: o.hostname, path: o.pathname + o.search, method: (cb || {}).method }; cb = last; }
      let failed = null;
      const r = {
        on: function (ev, fn) { if (ev === 'error') { failed = fn; } return r; }, setTimeout: function () { return r; }, destroy: function () { }, write: function () { },
        end: function (body) {
          const where = String((o && o.path) || (o && o.pathname) || '');
          if (where === '/say' && body) { try { w.said.push(JSON.parse(body)); } catch (e) { } }
          else if (where === '/say-targeted' && body) { answer(cb, targeted(body)); }
          else if (body && String((o && o.method) || '').toUpperCase() === 'POST') {
            try { w.toVoice.push({ path: where, body: JSON.parse(body), at: clock }); } catch (e) { }
          }
          // The site, when the scenario has one (opts.site): its answer to this path, or null while it is down.
          if (opts.site && typeof cb === 'function' && String((o && o.hostname) || '') === 'site.invalid') {
            const doc = opts.site(where, body ? JSON.parse(body) : null);
            if (doc) { answerWith(cb, doc); }
            else if (failed) { failed(new Error('the site is down')); }
            return;
          }
          if (where.indexOf('/commands') === 0 && typeof cb === 'function') {
            const list = waiting.splice(0);
            const h = {};
            const res = { statusCode: 200, headers: {}, on: function (ev, fn) { h[ev] = fn; return res; }, setEncoding: function () { }, resume: function () { } };
            cb(res);
            if (h.data) { h.data(JSON.stringify({ commands: list })); }
            if (h.end) { h.end(); }
          }
        }
      };
      return r;
    }
    // get(url, options, cb), the form the door reads its list with, sends itself.
    function get(o, options, cb) {
      if (typeof cb !== 'function') { return request(o, options); }
      const r = request(o, cb);
      r.end();
      return r;
    }
    return { request: request, get: get, createServer: function () { return { listen: function () { }, on: function () { }, close: function () { } }; } };
  }
  const HTTP = fakeHttp();
  function fakeRequire(name) {
    if (name === 'http' || name === 'https') { return HTTP; }
    if (name === 'child_process') { return { exec: function () { }, execFile: function () { }, spawn: function () { return { on: function () { }, stdout: { on: function () { } }, stderr: { on: function () { } } }; } }; }
    return require(name);
  }

  // --------------------------------------------------------- a process --
  let proc = null;
  let reloads = 0;
  /*
    The emote powers (#4577): lesser powers of Thornswood-Content.esp that
    the gamemode puts on every character (EMOTE_POWERS in its character
    block), so the engine's spell checks find them the way the server finds
    them in the content plugin: SPEL records whose SPIT names a lesser power
    (type 3 at offset 8, WAVE_POWER in scripts/mods/Add-ContentRecords.py).
  */
  function declareEmotePowers() {
    const m = /\bvar EMOTE_POWERS = (\[[^\]]*\]);/.exec(builtText);
    const list = m ? JSON.parse(m[1].replace(/'/g, '"')) : [];
    const spit = [0, 0, 0, 0, 0, 0, 0, 0, 3, 0, 0, 0].concat(new Array(24).fill(0));
    list.forEach(function (desc) {
      if (!records.has(w.idOf(desc) >>> 0)) { w.record(desc, 'SPEL', { fields: [{ type: 'SPIT', data: { bytes: spit } }] }); }
    });
  }
  /*
    A world that is done is over (#10087). done() takes the process back to
    the folder the harness started in, which is the checkout's root when a
    harness runs from there, and deletes this world's folder; the gamemode
    writes its logs by relative names, so anything of it that ran after that
    would write into the checkout. A harness whose gamemode did not load ends
    its checks with t.done(w), and every use of the world after that (a boot,
    a restart, a reload, the clock, an event or the server object) stops the
    harness here, saying why, instead of running the gamemode there.
  */
  let over = '';
  function alive(what) {
    if (over) { throw new Error('the stand-in world is done (' + over + '), so it cannot ' + what); }
  }
  function boot() {
    alive('boot');
    declareEmotePowers();
    if (STARTS_NPCS && !castDeclared) {
      castDeclared = true;
      const own = opts.tables && opts.tables.NPC_POPULATION_DATA;
      const catalogue = npcCatalogue();
      // A record the scenario declared itself (an item's weight, say) is kept.
      declareCast(own ? { population: own, types: catalogue.types } : catalogue, null, function (desc, type, extra) {
        if (!records.has(w.idOf(desc) >>> 0)) { w.record(desc, type, extra); }
      });
    }
    // Keep only live timers. Long scenarios run days of game time and a
    // completed HTTP deadline should cost nothing in each later clock step.
    // The set says which are live; the queue says which is due first, by
    // time and then by the order they were made, as Node runs two timers due
    // at the same moment. A cleared timer leaves the queue when it reaches
    // the front.
    const timers = new Set();
    const queue = timerQueue();
    let timersMade = 0;
    function register(t) {
      t.unref = function () { return t; };
      t.ref = t.unref;
      t.seq = timersMade++;
      timers.add(t);
      queue.push(t);
      return t;
    }
    function clear(t) {
      // Like Node, drop the callback now. The queue can keep its slot for
      // hours of simulated time, long past the reload that cancelled it.
      if (timers.delete(t)) t.fn = null;
    }
    function line() { w.log.push([].slice.call(arguments).map(String).join(' ')); }
    // Give the gamemode its own ordinary global object. Over the two
    // days of #7738 the same timers read globals millions of times. Going
    // through the extra proxy on each read cost 52 seconds on Windows.
    const box = vm.createContext(vm.constants.DONT_CONTEXTIFY);
    Object.assign(box, {
      mp: makeMp(), require: fakeRequire, process: process, Buffer: Buffer,
      console: { log: line, error: line, warn: line, info: line },
      setInterval: function (fn, ms) {
        const every = Math.max(1, Number(ms) || 1);
        return register({ fn, every, at: clock + every });
      },
      clearInterval: clear,
      setTimeout: function (fn, ms, ...args) {
        return register({ fn: () => fn.apply(null, args), at: clock + (Number(ms) || 0) });
      },
      clearTimeout: clear,
      setImmediate: function (fn) { return register({ fn, at: clock }); },
      clearImmediate: clear,
      queueMicrotask: queueMicrotask,
      Date: FakeDate, URL: URL, URLSearchParams: URLSearchParams, TextEncoder: TextEncoder, TextDecoder: TextDecoder
    });
    /*
      The dice (w.dice) go in before the gamemode loads, so a block that keeps
      Math.random itself (the durability block's api.random) rolls them too.
      Until a scenario holds them they roll as Math.random does.
    */
    vm.runInContext('Math.__standInRandom = Math.random; Math.random = function () {' +
      ' var d = globalThis.__standInDice; return typeof d === "number" ? d : Math.__standInRandom(); };', box);
    proc = { box: box, timers: timers, queue: queue, err: null };
    made = new Set();
    madeNeighbors = new Set();
    propertyDefinitions = new Map();
    madeVisible = new Set();
    savedReceipts = new Map();      // a new WorldState remembers no saved receipt
    runtimeIds = new Map();         // and every actor it loads is a new runtime object
    occupant = new Map();
    reloads = 0;
    load();
    return proc;
  }
  /* One load of the file into the process, as requireTemp does it. */
  function load() {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'skymp5-server'));
    const file = path.join(tmp, Math.random() + '-' + clock + '.js');
    fs.writeFileSync(file, gmText);
    delete proc.box.__thornswoodGamemodeLoaded;
    const m = { exports: {} };
    try {
      vm.runInContext('(function (exports, require, module, __filename, __dirname) {' + gmText + '\n})',
        proc.box, { filename: file })
        .call(m.exports, m.exports, fakeRequire, m, file, tmp);
    } catch (e) {
      proc.err = e;
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
    if (!proc.err) {
      const loaded = proc.box.__thornswoodGamemodeLoaded;
      if (typeof loaded === 'function') {
        try { loaded({ reload: reloads > 0, clientScriptsChanged: false }); } catch (e) { fault('__thornswoodGamemodeLoaded threw: ' + e.message); }
      }
    }
    reloads++;
  }
  /* The clock moved on by ms, every timer due in it run in order. */
  w.run = function (ms) {
    alive('run its clock');
    const end = clock + (ms || 0);
    for (;;) {
      const timers = proc.timers;
      const queue = proc.queue;
      while (queue.size() && !timers.has(queue.peek())) { queue.pop(); }
      const next = queue.size() ? queue.peek() : null;
      // The launchers renew their passes every minute and the front plugin sends them on.
      if (passAt <= end && (!next || passAt <= next.at)) {
        clock = Math.max(clock, passAt);
        passAt += PASS_EVERY;
        online.forEach(sendPass);
        if (++clientBeats % 2 === 0) { online.forEach(sendActive); }
        continue;
      }
      // The engine's own timers: a body's respawn (MpActor::RespawnWithDelay).
      const due = engineTimers.filter(function (e) { return e.at <= end && (!next || e.at <= next.at); })
        .sort(function (a, b) { return a.at - b.at; })[0];
      if (due) {
        clock = Math.max(clock, due.at);
        engineTimers.splice(engineTimers.indexOf(due), 1);
        due.fn();
        continue;
      }
      // The save storage acknowledges a batch every SAVE_EVERY (WorldState::TickSaveStorage).
      if (saveAt <= end && (!next || saveAt <= next.at)) {
        clock = Math.max(clock, saveAt);
        saveAt += SAVE_EVERY;
        acknowledgeSaves();
        continue;
      }
      if (!next || next.at > end) { break; }
      clock = Math.max(clock, next.at);
      if (next.every) { next.at += next.every; queue.moved(); } else { timers.delete(next); queue.pop(); }
      try { next.fn(); } catch (e) { w.threw.push(e && e.stack ? e.stack.split('\n').slice(0, 2).join(' ') : String(e)); }
    }
    clock = end;
  };
  w.boot = function () { boot(); return w.loaded(); };
  w.loaded = function () { return proc && !proc.err; };
  w.loadError = function () { return proc && proc.err ? (proc.err.stack || String(proc.err)) : ''; };
  w.box = function () { alive('hand out its gamemode\'s scope'); return proc.box; };
  w.timers = function () { return Array.from(proc.timers, t => ({ every: t.every || 0, at: t.at })); };
  w.mp = function () { alive('hand out its server object'); return proc.box.mp; };
  w.propertyDefinition = function (name) { return copy(propertyDefinitions.get(name)); };
  /* The gamemode deployed again while the server runs: same process, same mp. */
  w.reload = function () {
    // gamemodeLoad.ts clears the native registrations before reloading.
    alive('reload');
    made = new Set(); madeVisible = new Set(); madeNeighbors = new Set(); propertyDefinitions = new Map();
    proc.err = null; load(); return w.loaded();
  };
  /* The server stopped and started: a new process, the change forms through JSON. */
  w.restart = function () {
    alive('restart');
    store = new Map(JSON.parse(JSON.stringify(Array.from(store.entries()))));
    // valueAdds and hitMods are kept in the server's memory only (#8416, #9823).
    for (const row of store.values()) { row.isOpen = false; delete row.valueAdds; delete row.hitMods; }
    const was = online.slice();
    online = [];
    observations.clear();
    boot();
    return { loaded: w.loaded(), wasOnline: was };
  };

  // ------------------------------------------------------------ events --
  /* One event, as OnMpApiEvent hands it over. Answers true when allowed. */
  function fire(name, args, extra) {
    alive('send ' + name);
    const f = proc.box.mp[name];
    saw(0, 'event', name, copy(args));
    if (typeof f !== 'function') { return true; }
    const parsed = args.map(function (a) { return JSON.parse(JSON.stringify(a === undefined ? null : a)); });
    let r;
    try {
      r = f.apply(proc.box.mp, parsed.concat(extra || []));
    } catch (e) {
      fault(name + ' threw: ' + (e && e.message));
      return true;
    }
    if (r === undefined) { return true; }
    if (typeof r !== 'boolean') { fault(name + ' answered ' + JSON.stringify(r) + ', which is not true, false or undefined'); return true; }
    return r;
  }
  w.fire = fire;

  /* A person comes in through the login (thornswoodLogin.ts). Answers whether they were handed over. */
  w.arrive = function (actorId) {
    alive('let somebody in');
    actorId = actorId >>> 0;
    const row = store.get(actorId);
    if (!row) { throw new Error('no such character ' + actorId.toString(16)); }
    const user = users.has(actorId) ? users.get(actorId) : nextUser++;
    const hook = proc.box.mp.onThornswoodLogin;
    let handed = row.profileId;
    if (typeof hook === 'function') {
      let r;
      const nonce = crypto.randomBytes(24).toString('base64url');
      loggingIn.add(user);
      try {
        r = hook({ userId: user, profileId: row.profileId, nonce, proof: null });
        if (r === -1) {
          const pass = passFor(row.profileId);
          const mac = loginMac(passLoginKey(PASS_KEY, pass), nonce);
          r = hook({ userId: user, profileId: row.profileId, nonce, proof: { pass, mac } });
        }
      }
      catch (e) { fault('onThornswoodLogin threw: ' + e.message); return false; }
      finally { loggingIn.delete(user); }
      if (!(typeof r === 'number' && r > 0)) { saw(actorId, 'login', 'not handed over', r); return false; }
      handed = r;
    }
    if (handed !== row.profileId) { fault('login handed over profile ' + handed + ' for ' + row.profileId); }
    users.set(actorId, user);
    row.lastAnimEvent = null;   // not saved client side, so reset (PartOne::SetUserActor)
    if (online.indexOf(actorId) < 0) { online.push(actorId); }
    sendPass(actorId);
    saw(actorId, 'login', 'handed over', handed);
    return true;
  };
  /* A person disconnects: what they held open closes, they leave onlinePlayers. */
  w.observationRestored = function (owner) {
    const lease = observations.get(owner);
    if (lease && lease.closing) observations.delete(owner);
  };
  w.leave = function (actorId) {
    actorId = actorId >>> 0;
    // The fork's spawn.ts asks the gamemode first whether the character stays
    // in the world (#9823). w.leave answers what it said.
    const asks = proc && proc.box && proc.box.__thornswoodSpawn;
    const stays = !!(asks && typeof asks.leaving === 'function' && asks.leaving(actorId) === true);
    online = online.filter(function (a) { return a !== actorId; });
    observations.delete(actorId);
    for (const [ref, who] of occupant) {
      if (who === actorId) { occupant.delete(ref); const r = store.get(ref); if (r) { r.isOpen = false; } }
    }
    return stays;
  };
  /* A line from their game, through the voice service, then the poll's two seconds. */
  /*
    Each person's launcher and front plugin: a pass the site signed (makePass:
    profile, server, launcher version, Discord account, issued, ten minute
    expiry), sent as "/joinpass <pass>" over the command relay at the login
    and every minute after (PASS_EVERY).
  */
  const PASS_EVERY = 60000;
  let passAt = clock + PASS_EVERY;
  const engineTimers = [];
  const SAVE_EVERY = 100;
  let saveAt = clock + SAVE_EVERY;
  function passFor(pid) {
    let server = 'main';
    try { server = String(JSON.parse(fs.readFileSync(path.join(dir, 'server-settings.json'), 'utf8')).thornswoodServer || '').trim().toLowerCase() || 'main'; } catch (e) { }
    return mintPass(PASS_KEY, { p: pid, s: server, v: '9.9.9', d: 'discord-' + pid, i: clock, x: clock + 600000 });
  }
  function sendPass(actorId) {
    const row = store.get(actorId >>> 0);
    if (!row || !row.profileId) { return; }
    waiting.push({ profileId: row.profileId, text: '/joinpass ' + passFor(row.profileId), proven: true });
  }
  /*
    The idle prompt's watcher (thornswood-afk.js): while somebody is at the
    keys it says "/afk active" every two minutes at most, so the server knows
    they are there while the character stands still. w.idle(actor) takes
    them off the keys, and then only the server's own sample judges them.
  */
  let clientBeats = 0;
  const offKeys = new Set();
  function sendActive(actorId) {
    const row = store.get(actorId >>> 0);
    if (row && row.profileId && !offKeys.has(actorId >>> 0)) { waiting.push({ profileId: row.profileId, text: '/afk active', proven: true }); }
  }
  w.idle = function (actorId, off) { if (off === false) { offKeys.delete(actorId >>> 0); } else { offKeys.add(actorId >>> 0); } };
  w.say = function (actorId, text) { w.sayAll(actorId, [text]); };
  // Several lines queued together, so the gamemode's one poll collects them
  // and answers them at the same moment, as it does a person who sends two
  // before the next poll. A check that compares two answers that read the
  // clock (the needs bars) needs them read at one time (#6953).
  w.sayAll = function (actorId, texts) {
    const row = store.get(actorId >>> 0);
    for (const text of texts) { waiting.push({ profileId: row.profileId, text: text, proven: true }); }
    w.run(2000);
  };
  // Integration harnesses may hand over the actual authenticated relay result,
  // retaining its profile, provenance and command id through the real queue.
  w.relayCommand = function (command) { waiting.push(copy(command)); w.run(2000); };
  w.heard = function (actorId) {
    const pid = store.get(actorId >>> 0).profileId;
    return w.said.filter(function (s) { return s.profileId === pid && s.channel !== 'loot'; }).map(function (s) { return s.text; });
  };
  /* The last thing somebody of a world event said that they heard (POST /speak): { name, lines, actor }, or null. */
  w.spokenTo = function (actorId) {
    const pid = store.get(actorId >>> 0).profileId;
    return w.toVoice.filter(function (s) { return s.path === '/speak' && s.body.to.indexOf(pid) >= 0; }).map(function (s) { return s.body; }).pop() || null;
  };
  w.heardSince = function (actorId, n) { return w.heard(actorId).slice(n); };

  /*
    A press on a reference (MpObjectReference::Activate). Answers what the
    engine did: { allowed, opened, closed }.
  */
  w.activate = function (ref, actorId) {
    ref = ref >>> 0; actorId = actorId >>> 0;
    const row = store.get(ref);
    if (!row) { throw new Error('no such reference ' + ref.toString(16)); }
    const type = w.typeOf(ref);
    if ((type === 'CONT' || type === 'FURN') && occupant.get(ref) === actorId) {
      // The second activation: closes, and no event (ProcessActivateSecond).
      occupant.delete(ref);
      if (type === 'CONT') { row.isOpen = false; }
      saw(actorId, 'closed', ref, null);
      return { allowed: true, opened: false, closed: true };
    }
    // The engine's lock first (#9062, LockLetsPress): refused unless a
    // latched way out, before onActivate hears of the press.
    if (row.isLocked && !(type === 'DOOR' && row.lockLatch && row.teleport)) {
      saw(actorId, 'activate', ref, 'refused: locked');
      return { allowed: false, opened: false, closed: false, locked: true };
    }
    const allowed = fire('onActivate', [ref, actorId]);
    let opened = false;
    if (allowed && !row.isDisabled) {
      if (type === 'CONT' || type === 'FURN') {
        const reach = type === 'CONT' ? CONTAINER_REACH : BENCH_REACH;
        const held = occupant.get(ref);
        const free = !held || !store.has(held) || online.indexOf(held) < 0 || !near(held, ref, reach);
        if (free) {
          occupant.set(ref, actorId);
          if (type === 'CONT') { row.isOpen = true; }
          opened = true;
        }
      } else if (type === 'DOOR') {
        opened = true;
        if (row.teleport) { w.moveTo(actorId, row.teleport.cell, row.teleport.pos); }
      }
    }
    saw(actorId, 'activate', ref, { allowed: allowed, opened: opened });
    return { allowed: allowed, opened: opened, closed: false };
  };
  /*
    The same press from an honest client: a locked reference is never sent
    (activationService.ts); its game runs the lockpicking game instead. A
    latched way out is sent.
  */
  w.honestActivate = function (ref, actorId) {
    const row = store.get(ref >>> 0);
    if (row && row.isLocked && !(row.lockLatch && row.teleport)) {
      saw(actorId >>> 0, 'activate', ref >>> 0, 'not sent: locked');
      return { allowed: false, opened: false, notSent: true };
    }
    return w.activate(ref, actorId);
  };
  /*
    The lockpicking game won at a locked reference (#9062): the client's
    OpenLock, which the engine takes from somebody at it with a lockpick
    (MpObjectReference::OpenLock). The lock opens for everybody, and
    onLockOpened says who and how. Answers whether it opened.
  */
  w.pick = function (ref, actorId) {
    ref = ref >>> 0; actorId = actorId >>> 0;
    const row = store.get(ref);
    if (!row || !row.isLocked) { return false; }
    row.isLocked = false;
    if (row.teleport && row.teleport.door && store.has(row.teleport.door >>> 0)) {
      store.get(row.teleport.door >>> 0).isLocked = false;
    }
    saw(actorId, 'pick', ref, null);
    fire('onLockOpened', [ref, actorId, 'lockpick']);
    return true;
  };
  w.holds = function (ref) { return occupant.get(ref >>> 0) || 0; };
  /*
    The creation cellar and its nine hold doors, as game/data/chargen.json
    places them in Thornswood-Content.esp (Patrick, 20 Dec 2026). Declares
    each door's records and reference, before boot, and answers
    { desc, pos, doors, open(actorId, town) }: open stands the character 100
    units inside the cellar from that hold's door and presses it.
  */
  w.creationCellar = function () {
    const chargen = JSON.parse(fs.readFileSync(path.join(REPO_DIR, 'game', 'data', 'chargen.json'), 'utf8').replace(/^\uFEFF/, ''));
    const hall = chargen.hall, doors = {};
    Object.keys(chargen.hallDoors).forEach(function (town) {
      const d = chargen.hallDoors[town];
      w.record(d.base, 'DOOR');
      w.record(d.ref, 'REFR');
      doors[town] = w.ref(w.idOf(d.ref), { base: d.base, cell: hall.desc, pos: d.pos.slice(), angle: [0, 0, d.yaw] });
    });
    return {
      desc: hall.desc, pos: hall.pos.slice(), doors: doors,
      open: function (actorId, town) {
        const d = chargen.hallDoors[town];
        const dx = hall.pos[0] - d.pos[0], dy = hall.pos[1] - d.pos[1], len = Math.hypot(dx, dy) || 1;
        w.row(actorId).pos = [d.pos[0] + dx / len * 100, d.pos[1] + dy / len * 100, d.pos[2]];
        return w.activate(doors[town], actorId);
      }
    };
  };

  /*
    Moves count of a stack from one pack to another, the way RemoveItems does:
    the stack is the entry with this base and the same extra data (its name),
    since Inventory::Entry carries the name and EqualExceptCount compares it.
  */
  function sameStack(e, baseId, name) { return e.baseId === baseId && (e.name || '') === (name || ''); }
  function moveItems(from, to, baseId, count, name) {
    const ea = store.get(from).inventory.entries;
    const have = ea.filter(function (e) { return sameStack(e, baseId, name); }).reduce(function (n, e) { return n + e.count; }, 0);
    if (have < count) { return false; }
    let left = count;
    for (let i = 0; i < ea.length && left > 0; i++) {
      if (!sameStack(ea[i], baseId, name)) { continue; }
      const n = Math.min(left, ea[i].count);
      ea[i].count -= n; left -= n;
      if (ea[i].count <= 0) { ea.splice(i, 1); i--; }
    }
    if (to) { w.give(to, baseId, count, name ? { name: name } : null); }
    return true;
  }
  /*
    A put or a take. The event's arguments are the container, the actor, the
    base and the count (PutItemEvent: "TODO: implement extra data"), so the
    gamemode never sees the stack's name; the engine still moves that stack.
  */
  function putOrTake(name, ref, actorId, baseId, count, stackName) {
    ref = ref >>> 0; actorId = actorId >>> 0;
    if (occupant.get(ref) !== actorId) {
      // The engine throws before any event: the client is out of step with it.
      saw(actorId, name, ref, 'refused: does not occupy');
      return { sent: false, allowed: false, moved: false };
    }
    const allowed = fire(name, [ref, actorId, baseId, count]);
    let moved = false;
    if (allowed) {
      moved = name === 'onPutItem' ? moveItems(actorId, ref, baseId, count, stackName) : moveItems(ref, actorId, baseId, count, stackName);
      if (!moved) { fault(name + ' allowed ' + count + ' of ' + baseId.toString(16) + ' that was not there'); }
      // The engine says so once the take is done (TakeItemEvent.cpp, OnFireSuccess).
      if (moved && name === 'onTakeItem') { fire('onLootTaken', [actorId, ref, baseId, count]); }
    }
    return { sent: true, allowed: allowed, moved: moved };
  }
  w.put = function (ref, actorId, baseId, count, stackName) { return putOrTake('onPutItem', ref, actorId, baseId, count, stackName); };
  w.take = function (ref, actorId, baseId, count, stackName) { return putOrTake('onTakeItem', ref, actorId, baseId, count, stackName); };

  /*
    A craft at a bench (CraftService). c: { output, count, recipe (id or 0),
    inputs: [{ baseId, count }], effects }. during(), when given, runs once
    the work has started and before its time is up: the person may get up
    (w.craftLeave, the client's craftLeave packet, StopWork) or walk off.
    After the time the engine finishes the craft only if they are still at
    the bench (AtBench: same cell, within 512) and nothing stopped it.
    Answers { started, made, workMs, why }.
  */
  let craftStopped = new Set();
  w.craftLeave = function (actorId) { craftStopped.add(actorId >>> 0); };
  w.craft = function (actorId, bench, c, during) {
    actorId = actorId >>> 0; bench = bench >>> 0;
    const inputs = (c.inputs || []).map(function (x) { return { baseId: x.baseId, count: x.count }; });
    for (const x of inputs) { if (w.count(actorId, x.baseId) < x.count) { return { started: false, made: false, why: 'inputs' }; } }
    const args = [actorId, c.output, c.count || 1, c.recipe || 0, bench, c.effects === undefined ? null : c.effects, inputs];
    craftWorkFor = { actor: actorId, ms: 0 };
    let ok, ms;
    try { ok = fire('onCraftWork', args); } finally { ms = craftWorkFor.ms; craftWorkFor = null; }
    if (!ok) { return { started: false, made: false, workMs: 0, why: 'refused' }; }
    craftStopped.delete(actorId);
    if (during) { during(); }
    w.run(ms);
    if (craftStopped.has(actorId)) { craftStopped.delete(actorId); return { started: true, made: false, workMs: ms, why: 'left the bench' }; }
    if (!near(actorId, bench, WORK_REACH)) { return { started: true, made: false, workMs: ms, why: 'moved away from the bench' }; }
    for (const x of inputs) { if (w.count(actorId, x.baseId) < x.count) { return { started: true, made: false, workMs: ms, why: 'inputs' }; } }
    // CraftOutputBinding::Get inside onCraft: the craft's own output until the gamemode names another.
    craftOutputFor = { actor: actorId, out: { baseId: c.output >>> 0, count: c.count || 1 } };
    let allowed, out;
    try { allowed = fire('onCraft', args.concat([[]])); } finally { out = craftOutputFor.out; craftOutputFor = null; }
    if (!allowed) { return { started: true, made: false, workMs: ms, why: 'refused' }; }
    for (const x of inputs) { moveItems(actorId, 0, x.baseId, x.count); }
    const outBase = out && out.baseId ? out.baseId : c.output;
    const outCount = out && out.count ? out.count : (c.count || 1);
    w.give(actorId, outBase, outCount, out && out.name ? { name: out.name } : null);
    return { started: true, made: true, workMs: ms, output: outBase, count: outCount };
  };
  /*
    Eating or drinking (MpActor::OnEquip): the client equips the item; the
    engine goes on only for a record it knows as an ingredient (INGR) or a
    potion or food (ALCH) that is in the pack. It fires onEatItem, in which
    the gamemode may set eatItemScale (0 to 1, how much of the effects land),
    and then takes one off the pack WHATEVER the handler answered: the plain
    stack first, then one that differs only in its name (ResolveRemoval, for
    food named with its days left). Answers { sent, allowed, scale, taken }.
  */
  w.eat = function (actorId, baseId) {
    actorId = actorId >>> 0; baseId = baseId >>> 0;
    const r = records.get(baseId);
    if (!r || (r.type !== 'ALCH' && r.type !== 'INGR')) { return { sent: false, why: 'not food, drink or an ingredient' }; }
    if (w.count(actorId, baseId) < 1) { return { sent: false, why: 'not in the pack' }; }
    eatScaleFor = { actor: actorId, scale: 1 };
    let allowed, scale;
    try { allowed = fire('onEatItem', [actorId, baseId]); } finally { scale = eatScaleFor.scale; eatScaleFor = null; }
    const ea = store.get(actorId).inventory.entries;
    const plain = ea.find(function (e) { return e.baseId === baseId && !e.name && e.count > 0; });
    const named = plain || ea.find(function (e) { return e.baseId === baseId && e.count > 0; });
    const taken = moveItems(actorId, 0, baseId, 1, named.name);
    return { sent: true, allowed: allowed, scale: scale, taken: taken };
  };
  /*
    A poison put on the weapon in hand (ActionListener::OnPoisonWeapon,
    #10529): the bottle has to be in the pack and the weapon worn with no
    poison on it. One bottle leaves the pack, the poison is on the weapon, and
    onWeaponPoisoned says so afterwards.
  */
  w.poison = function (actorId, poisonId, weaponId) {
    actorId = actorId >>> 0; poisonId = poisonId >>> 0; weaponId = weaponId >>> 0;
    if (w.count(actorId, poisonId) < 1) { return { sent: false, why: 'not in the pack' }; }
    const blade = store.get(actorId).inventory.entries.find(function (e) { return e.baseId === weaponId && (e.worn || e.wornLeft) && !e.poisonId; });
    if (!blade) { return { sent: false, why: 'no such weapon in hand without a poison' }; }
    moveItems(actorId, 0, poisonId, 1, '');
    blade.poisonId = poisonId; blade.poisonCount = 1;
    fire('onWeaponPoisoned', [actorId, poisonId, weaponId]);
    return { sent: true };
  };
  /*
    A book read (MpActor::OnEquip, ReadBook): only one in the pack is read.
    onReadBook goes first; false keeps the book and the spell (the client is
    told to RemoveSpell, OnFireBlocked). Otherwise, for a book whose DATA
    carries TeachesSpell (0x04) with the spell at offset 4, a spell the
    character has not learned is learned and the book leaves the pack; one
    already learned leaves the book where it is (ReadBookEvent::OnFireSuccess).
    Answers { sent, allowed, learned }.
  */
  w.readBook = function (actorId, baseId) {
    actorId = actorId >>> 0; baseId = baseId >>> 0;
    const rec = records.get(baseId);
    if (!rec || rec.type !== 'BOOK') { return { sent: false, why: 'not a book' }; }
    if (w.count(actorId, baseId) < 1) { return { sent: false, why: 'not in the pack' }; }
    const allowed = fire('onReadBook', [actorId, baseId]);
    if (allowed === false) { return { sent: true, allowed: false, learned: false }; }
    const res = lookupRecord(baseId);
    const data = ((res.record && res.record.fields) || []).find(function (f) { return f.type === 'DATA'; });
    const b = data ? data.data : [];
    if (!(b.length >= 8 && (b[0] & 0x04))) { return { sent: true, allowed: allowed, learned: false }; }
    const spellId = res.toGlobalRecordId((b[4] | (b[5] << 8) | (b[6] << 16)) + b[7] * 0x1000000);
    const row = store.get(actorId);
    row.learnedSpells = row.learnedSpells || [];
    if (row.learnedSpells.indexOf(spellId) !== -1) { return { sent: true, allowed: allowed, learned: false }; }
    row.learnedSpells.push(spellId);
    moveItems(actorId, 0, baseId, 1, '');
    return { sent: true, allowed: allowed, learned: true };
  };
  /* The spells the engine holds for a character (ChangeForm learnedSpells), as global ids. */
  w.spellsOf = function (actorId) { const r = store.get(actorId >>> 0); return r && r.learnedSpells ? r.learnedSpells.slice() : []; };
  w.equip = function (actorId, baseId) { return fire('onEquipItemAttempt', [actorId >>> 0, baseId]); };
  w.drop = function (actorId, baseId, count) { return fire('onDropItem', [actorId >>> 0, baseId, count]); };
  /* Going down and dying (MpActor): onDying, onDeath, and onRespawn after delayMs. */
  /*
    MpActor::SendAndSetDeathState: dying and coming back each make the actor
    a new runtime object (InvalidateRuntimeIdentity), and a server-controlled
    one comes back one life generation on (_skympNpcLifeGeneration). A
    delayMs of null leaves the body lying (a placed NPC's respawn is hours);
    left out, the body lies its spawnDelay (MpChangeForm, 25 seconds unless
    something wrote it), as MpActor::RespawnWithDelay reads it.
  */
  /*
    A write that takes health to nothing (MpActor::NetSetPercentages,
    SetPercentage, fork #101): onDying is asked first, and false keeps them
    alive at dyingHealth; otherwise the death is sent, onDeath is raised with
    the killer (none for a bleed), and the body lies its spawnDelay before the
    engine stands it up (RespawnWithDelay).
  */
  function maxHealthOf(row) { return Number(row.maxHealth) > 0 ? Number(row.maxHealth) : 100; }
  w.health = function (actorId) { const r = store.get(actorId >>> 0); return r && r.percentages ? r.percentages.health : undefined; };
  /* Health written to nothing, by a blow or by the gamemode's own write (NetSetPercentages, then SetPercentages' Kill). */
  function toNothing(actorId, p, killerId) {
    const row = store.get(actorId);
    const before = row.percentages?.health ?? 1;
    delete row.dyingHealth;
    const refused = fire('onDying', [actorId, killerId || 0, before]) === false;
    const kept = row.dyingHealth ?? before;
    delete row.dyingHealth;
    if (refused && kept > 0) {
      row.percentages = Object.assign({}, p, { health: kept });
      return;
    }
    row.percentages = p;
    row.isDead = true;
    runtimeIds.delete(actorId);
    fire('onDeath', [actorId, killerId || 0]);
    const lies = Number(row.spawnDelay);
    engineTimers.push({ at: clock + (lies >= 0 ? lies : 25) * 1000, fn: function () { w.respawn(actorId); } });
  }
  w.toNothing = toNothing;
  w.hurtBy = function (actorId, points, killerId) {
    actorId = actorId >>> 0;
    const row = store.get(actorId);
    if (!row || row.isDead) { return; }
    const p = Object.assign({ health: 1, magicka: 1, stamina: 1 }, row.percentages || {});
    p.health = Math.max(0, p.health - points / maxHealthOf(row));
    if (p.health > 0) { row.percentages = p; return; }
    toNothing(actorId, p, killerId);
  };
  /*
    A blow (ActionListener::OnWeaponHit): the server decides a block, sends
    OnHit to the target (akAggressor, akSource, akProjectile, abPowerAttack,
    abSneakAttack, abBashAttack, abHitBlocked), works out the damage, asks
    onBlow what lands (BlowEvent, #10530) and writes health in the same call.
    opts: { power, sneak, bash, blocked, perfect, spell, gallop, stamina, damage, stopped } with damage
    and stopped (what a block kept off) in health points. A source of 0 is a
    fist or a claw.
  */
  w.hit = function (targetId, aggressorId, source, opts) {
    opts = opts || {};
    targetId = targetId >>> 0;
    fire('onPapyrusEvent:OnHit', [targetId, { type: 'form', desc: w.descOf(aggressorId >>> 0) },
      source ? { type: 'espm', desc: typeof source === 'string' ? source : w.descOf(source) } : null, null,
      !!opts.power, !!opts.sneak, !!opts.bash, !!opts.blocked]);
    if (!opts.damage && !opts.stopped) { return; }
    const row = store.get(targetId);
    if (!row || row.isDead) { return; }
    const from = typeof source === 'string' ? proc.box.mp.getIdFromDesc(source) : (source || 0);
    openBlow = { target: targetId, damage: opts.damage || 0 };
    fire('onBlow', [targetId, aggressorId >>> 0, from, {
      damage: opts.damage || 0, stopped: opts.stopped || 0,
      health: Number((row.percentages || { health: 1 }).health) * maxHealthOf(row),
      stamina: opts.stamina === undefined ? 100 : opts.stamina,
      power: !!opts.power, bash: !!opts.bash, sneak: !!opts.sneak, blocked: !!opts.blocked,
      perfect: !!opts.perfect, spell: !!opts.spell, gallop: !!opts.gallop
    }]);
    const lands = openBlow.damage;
    openBlow = null;
    if (lands > 0) { w.hurtBy(targetId, lands, aggressorId >>> 0); }
  };
  /*
    The dice: while a scenario holds them at a number, every Math.random in
    the gamemode comes up that number (a roll it checks, and whatever else
    rolls in that window); w.dice(null) lets them roll for themselves again.
  */
  w.dice = function (value) {
    proc.box.__standInDice = (value === null || value === undefined) ? null : Number(value);
  };
  w.die = function (actorId, killerId, delayMs) {
    actorId = actorId >>> 0;
    fire('onDying', [actorId, killerId || 0]);
    store.get(actorId).isDead = true;
    runtimeIds.delete(actorId);
    fire('onDeath', [actorId, killerId || 0]);
    if (delayMs === null) { return; }
    const lies = Number(store.get(actorId).spawnDelay);
    w.run(delayMs === undefined ? (lies >= 0 ? lies : 25) * 1000 : delayMs);
    w.respawn(actorId);
  };
  /*
    MpActor::Respawn fires RespawnEvent; false from a listener blocks it and
    the actor stays dead (GameModeEvent::Fire, OnFireBlocked). Otherwise
    OnFireSuccess stands it up at GetSpawnPoint(): a character's spawnPoint,
    or a placed reference's own place in the plugin (GetEditorLocationalData),
    wherever it fell.
  */
  w.respawn = function (actorId, whereItLies) {
    actorId = actorId >>> 0;
    const row = store.get(actorId);
    if (!row.isDead) { return; }
    if (fire('onRespawn', [actorId]) === false) { return; }
    if (row.serverControlled) { row._skympNpcLifeGeneration = (Number(row._skympNpcLifeGeneration) || 0) + 1; }
    row.isDead = false;
    runtimeIds.delete(actorId);
    // SendAndSetDeathState: the respawn percentages, full unless written.
    row.percentages = Object.assign({ health: 1, magicka: 1, stamina: 1 }, row.respawnPercentages || {});
    if (whereItLies) { return; }
    const sp = row.spawnPoint;
    const placed = records.get(actorId);
    if ((row.profileId || actorId >= 0xff000000) && sp && sp.cellOrWorldDesc && Array.isArray(sp.pos)) {
      row.worldOrCellDesc = sp.cellOrWorldDesc;
      row.pos = sp.pos.slice();
    } else if (!(row.profileId >= 0) && actorId < 0xff000000 && placed && placed.type === 'ACHR') {
      // GetSpawnPoint for a placed reference is GetEditorLocationalData: its
      // place in the plugin, wherever it fell.
      const data = (placed.fields || []).find(function (f) { return f.type === 'DATA'; });
      row.worldOrCellDesc = placed.cell || '3c:Skyrim.esm';
      if (data && data.data && data.data.floats) { row.pos = data.data.floats.slice(0, 3); }
    }
  };

  // ------------------------------------------------------------ the end --
  /* Lines the gamemode logged that match re. */
  w.logged = function (re) { return w.log.filter(function (l) { return re.test(l); }); };
  w.done = function () {
    if (!over) { over = w.loaded() ? 'its checks ended' : 'its gamemode did not load'; }
    process.chdir(START);
    try { fs.rmSync(dir, { recursive: true, force: true }); } catch (e) { }
  };
  w.readPrivate = function (name) {
    try { return JSON.parse(fs.readFileSync(path.join(dir, 'private', name), 'utf8')); } catch (e) { return null; }
  };
  /* A file in the private folder written from outside the gamemode, as the door's fetch of the site writes allowed.json. */
  w.writePrivate = function (name, value) {
    fs.writeFileSync(path.join(dir, 'private', name), typeof value === 'string' ? value : JSON.stringify(value));
  };
  return w;
}

/*
  The placed cast and the item records the gamemode's NPC startup reads, out
  of game/gamemode.js itself: NPC_POPULATION_DATA (its plugins, which a world
  with this load order must have, and keep, the placed people), and the
  record type of every item its merchant and quest catalogues name (their
  "types" and "itemTypes" tables and each "item" named with an "itemType").
  w.cast(catalogue, races) declares them all: each kept person's base as an
  NPC_ (with races[species] as its race when given) and its placement as an
  ACHR at its cell, place and turn, and each item record by its type.
*/
/*
  The alpha merchant ledger the box is given, as the files a world writes
  (#8124). Made once a run: every main and dev world starts with it.
*/
let ledgerCache = null;
function alphaLedgerFiles() {
  if (!ledgerCache) {
    ledgerCache = require('../scripts/ops/New-AlphaMerchantLedger.js').createAlphaMerchantLedger(
      require('../game/data/merchant-roster.json'), require('../game/data/npc-population.json'));
  }
  return { 'private/merchant-ledger.json': ledgerCache, 'private/merchant-ledger.initialized': '1' };
}
/*
  The omens' file once every hold has drawn for the week of this moment
  (dungeon-omens.ts). Which dungeon gets an omen, and which one, is chance: a
  second of every enemy, or of the boss, keeps a dungeon from being cleared
  until they fall too, so a harness that clears one passed or failed by the
  draw (#11103). test-dungeon-omens.js draws, and holds what each omen does.
*/
function drawnOmens(start) {
  const week = Math.floor((start - Date.UTC(1970, 0, 4, 7)) / (7 * 24 * 3600000)), drawn = {};
  require('../game/data/dungeon-tiers.json').places.forEach(function (p) {
    drawn[p.hold.replace(/^the /, 'The ')] = { week: week, key: '' };
  });
  return { 'private/dungeon-omens.json': { version: 1, omens: {}, drawn: drawn } };
}
let catalogueCache = null;
function npcCatalogue() {
  if (catalogueCache) { return catalogueCache; }
  const gm = builtGamemode();
  // The catalogue is the table NPC_POPULATION_DATA too (#5191, stage 4).
  const population = require('./gamemode-tables.js').inGamemode(gm, 'NPC_POPULATION_DATA');
  // The item catalogues are tables beside the gamemode since #5191 (#5427).
  const tables = path.join(REPO_DIR, 'game', 'gamemode-tables');
  const text = [gm].concat(fs.readdirSync(tables).filter(function (n) { return /\.json$/.test(n); }).sort()
    .map(function (n) { return fs.readFileSync(path.join(tables, n), 'utf8'); })).join('\n');
  const types = {};
  function objectsAfter(key) {
    const out = [];
    for (let from = 0; ;) {
      const k = text.indexOf(key, from);
      if (k < 0) { break; }
      const open = k + key.length - 1;
      let depth = 0, quoted = false, escaped = false;
      for (let n = open; n < text.length; n++) {
        const c = text[n];
        if (quoted) { if (escaped) { escaped = false; } else if (c === '\\') { escaped = true; } else if (c === '"') { quoted = false; } continue; }
        if (c === '"') { quoted = true; } else if (c === '{') { depth++; } else if (c === '}' && --depth === 0) {
          try { out.push(JSON.parse(text.slice(open, n + 1))); } catch (e) { }
          break;
        }
      }
      from = k + 1;
    }
    return out;
  }
  objectsAfter('"types":{').concat(objectsAfter('"itemTypes":{')).forEach(function (o) {
    Object.keys(o).forEach(function (k) { if (typeof o[k] === 'string') { types[k] = o[k]; } });
  });
  const re = /"item":"([0-9a-f]+:[^"]+)"[^{}[\]]*?"itemType":"([A-Z]+)"/g;
  let m;
  while ((m = re.exec(text))) { types[m[1]] = m[2]; }
  catalogueCache = { population: population, types: types };
  return catalogueCache;
}

/* The PASS and FAIL lines every harness prints, and the exit code. */
function checks() {
  let pass = 0, fail = 0;
  const c = {
    yes: function (what, ok) {
      if (ok) { pass++; console.log('PASS  ' + what); } else { fail++; console.log('FAIL  ' + what); }
      return !!ok;
    },
    done: function (w) {
      if (w) {
        // A scenario whose gamemode did not load has checked nothing (#5427).
        c.yes('Y the gamemode loaded and stayed loaded' + (w.loaded() ? '' : ': ' + String(w.loadError()).split('\n')[0]), w.loaded());
        // A server whose NPCs did not start is closed to everybody (#4777), so a
        // world whose start failed has checked a closed server. Says why (#8124).
        const npcs = w.logged(/NPC server runtime failed to start/);
        c.yes('Y the NPCs started' + (npcs.length ? ': ' + npcs[0] : ''), npcs.length === 0);
        // Guild work, kill jobs and their staff commands are custom-quests.ts,
        // which says so and goes without when its start throws: two help
        // entries for one command and role stopped it on every server from
        // #9328 on, and no check here saw it.
        const quests = w.logged(/custom quests failed to start/);
        c.yes('Y guild work started' + (quests.length ? ': ' + quests[0] : ''), quests.length === 0);
        // Every scenario's last check (#4522): nothing asked the server for a method it does not have.
        const names = Object.keys(w.missing);
        c.yes('Z the gamemode asked the server for no method the engine does not have (' +
              names.map(function (k) { return 'mp.' + k + ' ' + w.missing[k] + 'x'; }).join(', ') + ')', names.length === 0);
        w.done();
      }
      console.log('');
      console.log(pass + ' passed, ' + fail + ' failed');
      process.exitCode = fail ? 1 : 0;
    }
  };
  return c;
}

module.exports = { world: world, checks: checks, builtGamemode: builtGamemode, npcCatalogue: npcCatalogue, realmClock: realmClock, BUILT_IN: BUILT_IN, REPO_DIR: REPO_DIR };
