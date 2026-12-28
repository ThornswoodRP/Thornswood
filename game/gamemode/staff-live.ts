// ==== thornswood staff live ====
/*
  ============================================================================
  THE SITE'S LIVE PAGE FOR STAFF (#9079).

  Patrick, 13 Dec 2026 (page answer A on upstream SkyMP's admin panel): take
  its live views into our own staff area, behind the staff sign in we
  already use. Upstream ran a web panel inside the game server. Ours stays
  where the staff area is, the site, and this server keeps the site told.

  THE TURN. This server asks the site POST /api/live (the door's
  __thornswoodAskSite: door.json names the site, /dev for the dev server,
  and the door key goes in a header) with who is in the world and what it
  did with the asks it had, and gets the asks still waiting for it. The
  site answers with when to come back: every 2 seconds while somebody has
  the live page open for this server, every 10 seconds otherwise
  (NEXT_MOST_MS caps whatever it says), so an open page sees a kick done
  within a couple of seconds and a closed one costs one small request now
  and then.

  WHO IS IN THE WORLD, each turn: profile, character name, the Discord
  account the door's list names, where they are, their health, and whether
  they are silenced or frozen. Light on purpose: a pack and a profile are
  asked for one person at a time (look, below).

  THE ASKS: { id, act, pid, name, why, minutes, text, byName, byId }.
  kick, warn, silence, unsilence, message and announce go to the staff
  block's fromSite, the same doers the in-game words use, so the person is
  told the same sentence and the staff channel hears of it from the same
  record, marked as done from the site. look answers with the person's
  pack and profile for the page and changes nothing, so it is not recorded.

  ONCE. An ask done is kept by id (DONE_KEPT of them), so an ask the site
  hands over again, because this server's answer had not reached it yet,
  is answered from what was done rather than done twice.
  ============================================================================
*/
(function () {
  'use strict';
  var g = (typeof globalThis !== 'undefined') ? globalThis : this;
  var FIRST_MS = 10000;
  var NEXT_LEAST_MS = 1000;
  var NEXT_MOST_MS = 30000;
  var DONE_KEPT = 200;
  var NAME_EVERY_MS = 10000;
  var PACK_MOST = 400;
  // Gold, Skyrim.esm's 0xF, by its base id as the other blocks count it, so
  // no gold descriptor is named outside the one mint (tests/test-one-mint.js).
  var GOLD_BASE = 0x0000000F;

  function llog() {
    var a = ['[thornswood staff live]'];
    for (var i = 0; i < arguments.length; i++) { a.push(String(arguments[i]).replace(/[\u0000-\u001f\u007f]/g, ' ')); }
    try { console.log(a.join(' ')); } catch (e) { /* nowhere to say it: the console itself failed */ }
  }

  // On globalThis, so a hot reload keeps the answers not yet handed back.
  if (!g.__thornswoodStaffLiveState) { g.__thornswoodStaffLiveState = { answers: [], doneIds: [], asking: false, said: '', names: {} }; }
  var state = g.__thornswoodStaffLiveState;
  if (!state.names) { state.names = {}; }

  function read(actor, property) {
    try { return mp.get(actor, property); } catch (e) { return undefined; }
  }
  function online() {
    try { return mp.get(0, 'onlinePlayers') || []; } catch (e) { return []; }
  }
  function percent(v) {
    return (typeof v === 'number' && Number.isFinite(v)) ? Math.round(v * 100) : null;
  }
  function placeOf(desc, pos) {
    var f = g.__thornswoodPlaceName;
    var name = '';
    try { name = typeof f === 'function' ? String(f(desc, pos) || '') : ''; } catch (e) { name = ''; }
    return name || String(desc || '');
  }
  /* The name off the appearance, which is a whole document the engine
     parses on every read, so once every NAME_EVERY_MS a person (#5431). */
  function nameOf(actor, now) {
    var known = state.names[actor];
    if (!known || now - known.at >= NAME_EVERY_MS || now < known.at) {
      var ap = read(actor, 'appearance');
      known = state.names[actor] = { name: String((ap && ap.name) || ''), at: now };
    }
    return known.name;
  }

  /* Who is in the world, for the page. */
  function people(now) {
    var staff = g.__thornswoodStaff;
    var accountOf = g.__thornswoodAccountOf;
    var all = online();
    var out = [];
    var still = {};
    for (var i = 0; i < all.length && out.length < 200; i++) {
      var actor = Number(all[i]) || 0;
      if (!actor) { continue; }
      still[actor] = true;
      var pid = Number(read(actor, 'profileId')) || 0;
      if (!pid) { continue; }
      var desc = String(read(actor, 'worldOrCellDesc') || '');
      var vitals = read(actor, 'percentages') || {};
      var account = '';
      try { account = typeof accountOf === 'function' ? String(accountOf(pid) || '') : ''; } catch (e) { account = ''; }
      var silenced = 0;
      try { silenced = staff && staff.silencedFor ? Number(staff.silencedFor(pid)) || 0 : 0; } catch (e) { silenced = 0; }
      out.push({
        pid: pid, name: nameOf(actor, now), actor: (actor >>> 0).toString(16), account: account,
        place: placeOf(desc, read(actor, 'pos')), cell: desc, health: percent(vitals.health),
        silenced: silenced, frozen: !!(staff && staff.state && staff.state.frozen && staff.state.frozen[pid])
      });
    }
    for (var gone in state.names) {
      if (Object.prototype.hasOwnProperty.call(state.names, gone) && !still[gone]) { delete state.names[gone]; }
    }
    return out;
  }

  /* One person's pack and profile, for the page. Changes nothing. */
  function look(ask) {
    var pid = Number(ask.pid) || 0;
    var actor = 0;
    var all = online();
    for (var i = 0; i < all.length; i++) {
      if ((Number(read(all[i], 'profileId')) || 0) === pid) { actor = Number(all[i]) || 0; break; }
    }
    if (!pid || !actor) { return { ok: false, said: 'Profile ' + pid + ' is not in the world.' }; }
    var prop = g.__thornswoodProperty;
    // Read through mp.get by name, as every pack is (tests/test-one-mint.js).
    var inv = null;
    try { inv = mp.get(actor, 'inventory'); } catch (errInv) { inv = null; }
    inv = inv || { entries: [] };
    var entries = Array.isArray(inv.entries) ? inv.entries : [];
    var pack = [];
    var gold = 0;
    for (var k = 0; k < entries.length && pack.length < PACK_MOST; k++) {
      var e = entries[k];
      if (!e) { continue; }
      var count = Number(e.count) || 1;
      var base = Number(e.baseId) || 0;
      var record = '';
      try { record = String(mp.getDescFromId(base) || ''); } catch (err) { record = ''; }
      if (base === GOLD_BASE) { gold += count; }
      var name = '';
      try { name = prop && typeof prop.itemName === 'function' ? String(prop.itemName(e) || '') : ''; } catch (err2) { name = ''; }
      pack.push({ name: name || record || 'something', record: record, count: count, worn: !!(e.worn || e.wornLeft) });
    }
    var saved = read(actor, 'thornswoodCharacter');
    var ch = (saved && typeof saved === 'object' && saved.v === 1) ? saved : null;
    var table = g.__thornswoodProgression && g.__thornswoodProgression.TABLE;
    function named(key, list) {
      return (key && list && Object.prototype.hasOwnProperty.call(list, key) && list[key]) ? String(list[key].name || key) : '';
    }
    var vitals = read(actor, 'percentages') || {};
    var needs = read(actor, 'thornswoodNeeds') || {};
    var pos = read(actor, 'pos');
    var desc = String(read(actor, 'worldOrCellDesc') || '');
    var ap = read(actor, 'appearance') || {};
    return { ok: true, said: '', look: {
      pid: pid, name: String(ap.name || ''), actor: (actor >>> 0).toString(16),
      place: placeOf(desc, pos), cell: desc,
      pos: Array.isArray(pos) ? pos.map(function (n) { return Math.round(Number(n) || 0); }) : [],
      health: percent(vitals.health), magicka: percent(vitals.magicka), stamina: percent(vitals.stamina),
      food: Number(needs.food), drink: Number(needs.drink), rest: Number(needs.rest), temp: Number(needs.temp),
      cls: ch ? (named(ch.cls, table && table.classes) || String(ch.cls || '')) : '',
      prof: ch ? (named(ch.prof, table && table.professions) || String(ch.prof || '')) : '',
      gold: gold, pack: pack, more: entries.length > pack.length
    } };
  }

  /* One ask, answered: { id, ok, said, look? }. Never throws. */
  function doAsk(ask) {
    var id = String((ask && ask.id) || '');
    if (!id) { return null; }
    var r;
    try {
      if (ask.act === 'look') {
        var policy=g.__thornswoodStaffPermissions;
        r=policy&&policy.siteActive()&&!policy.siteAllows(String(ask.byId||''),'online','staff')?{ok:false,said:'That one is not yours to run.'}:look(ask);
      }
      else {
        var staff = g.__thornswoodStaff;
        r = (staff && typeof staff.fromSite === 'function') ? staff.fromSite(ask)
          : { ok: false, said: 'The staff commands are not running on this server.' };
      }
    } catch (e) {
      r = { ok: false, said: 'The game server could not do it: ' + String((e && e.message) || e) };
    }
    if (ask.act !== 'look') { llog(String(ask.byName || 'staff'), 'from the site:', ask.act, 'profile', ask.pid || '-', r.ok ? 'done' : 'not done', r.said || ''); }
    var out = { id: id, ok: !!r.ok, said: String(r.said || '') };
    if (r.look) { out.look = r.look; }
    return out;
  }

  function schedule(ms) {
    if (g.__thornswoodStaffLiveTimer) { try { clearTimeout(g.__thornswoodStaffLiveTimer); } catch (e) { /* already gone */ } }
    g.__thornswoodStaffLiveTimer = setTimeout(function () {
      try { turn(); } catch (e) { state.asking = false; llog('the turn threw:', String((e && e.message) || e)); schedule(FIRST_MS); }
    }, ms);
  }

  function turn() {
    // A list of deleted characters staff wrote while the server runs is let
    // go on the turn after it lands (the release block, #9567).
    if (typeof g.__thornswoodReleaseList === 'function') { g.__thornswoodReleaseList(); }
    if (state.asking) { return; }
    var ask = g.__thornswoodAskSite;
    if (typeof ask !== 'function') { schedule(FIRST_MS); return; }
    var handing = state.answers.slice();
    state.asking = true;
    var policy=g.__thornswoodStaffPermissions;
    var world=g.__thornswoodStaffWorld,announcementCap=!!(world&&world.announcementCapability&&world.announcementCapability());
    var copyDone=state.copyDone||policy&&policy.lastCopy&&policy.lastCopy()||null;
    var deletedHanding = (state.deleted || []).slice();
    ask('/api/live', Object.assign({ at: Date.now(), people: people(Date.now()), done: handing, deletedCharacters: deletedHanding },policy&&policy.siteActive()?{rolePolicy:policy.snapshot()}:{},copyDone?{policyCopyDone:copyDone}:{},announcementCap?{announcementCapability:true,announcementReceipts:world.remoteReceipts(state.announcementIds||[])}:{},g.__thornswoodEvents?{eventReminders:g.__thornswoodEvents.reminders()}:{}),  function (why, doc) {
      state.asking = false;
      if (why) {
        if (why !== state.said) { llog('the site was not asked:', why, '; the answers are kept for the next turn'); state.said = why; }
        schedule(FIRST_MS);
        return;
      }
      state.said = '';
      state.answers.splice(0, handing.length);
      if(copyDone)state.copyDone=null;
      if(doc&&doc.policyCopy&&policy&&policy.copyFromDev&&policy.realm()==='main'){
        state.copyDone=policy.copyFromDev(doc.policyCopy);
        if(state.copyDone.ok&&g.__thornswoodServerMenu&&g.__thornswoodServerMenu.rolesRead)g.__thornswoodServerMenu.rolesRead();
      }
      if(announcementCap&&doc&&policy&&doc.server===policy.realm()&&g.__thornswoodStaffWorld===world&&Array.isArray(doc.announcements)){
        state.announcementIds=doc.announcements.map(r=>r.id);world.receiveRemote(doc.announcements);
      }
      /*
        CHARACTERS DELETED AT THE CHARACTER CHOICE (#9567). The site hands
        the profiles on this server's delete queue; the release block lets
        go of each in the running world, and the ones it finished go back
        on the next turn, which takes them off the queue. A finished one is
        handed back until the site's answer no longer names it.
      */
      var deletions = (doc && Array.isArray(doc.deletions)) ? doc.deletions : [];
      state.deleted = (state.deleted || []).filter(function (n) { return deletions.indexOf(n) !== -1; });
      var releaseNow = g.__thornswoodReleaseNow;
      var fresh = deletions.filter(function (n) { return state.deleted.indexOf(n) === -1; });
      var letGo = [];
      if (fresh.length && typeof releaseNow === 'function') {
        try { letGo = releaseNow(fresh); state.deleted = state.deleted.concat(letGo); }
        catch (e) { llog('a delete could not be let go:', String((e && e.message) || e).replace(/\d{3,}/g, '#')); }
      }
      var waiting = (doc && Array.isArray(doc.waiting)) ? doc.waiting : [];
      for (var i = 0; i < waiting.length; i++) {
        var w = waiting[i] || {};
        var id = String(w.id || '');
        if (!id || state.doneIds.indexOf(id) !== -1) { continue; }
        var a = doAsk(w);
        if (!a) { continue; }
        state.answers.push(a);
        state.doneIds.push(id);
      }
      if (state.doneIds.length > DONE_KEPT) { state.doneIds.splice(0, state.doneIds.length - DONE_KEPT); }
      var next = Number(doc && doc.next) || FIRST_MS;
      // Straight back when there are answers to hand over, so a kick shows done.
      schedule(state.answers.length||state.copyDone||letGo.length ? NEXT_LEAST_MS : Math.max(NEXT_LEAST_MS, Math.min(NEXT_MOST_MS, next)));
    });
  }

  state.asking = false;
  schedule(FIRST_MS);
  g.__thornswoodStaffLive = { turn: turn, doAsk: doAsk, people: people, look: look,
                              answers: function () { return state.answers.slice(); } };
  llog('ready: the site\'s live page is told who is in the world, and its asks are taken');
})();
// ==== end thornswood staff live ====
