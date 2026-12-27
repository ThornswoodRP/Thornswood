/* Durable, server-local roleplay events. Only the approved public event fields
   leave the register; who signed up and what each is owed are private to staff.

   WHERE THE GOLD COMES FROM (Patrick, 21 Dec 2026). A group's event is paid by
   its host: the gold for every place leaves the host's own pack when the event
   is sent in, is held on this register, and what is not given goes back. Only
   an event of staff's own makes new gold, and one that gives over 1,000 each
   waits for the Council like a quest reward of that size.

   HOW IT IS PAID ONCE. Every movement of gold or goods has an id. The pack and
   the id (in the character's RECEIPT property) are written in one change by
   quest-transactions.js, and the register forgets the movement only once that
   pack is saved. So whichever of the two a stopped server kept, the next look
   finds the id or does not, and never pays twice or takes without holding.
   Somebody away keeps what they are owed until they are next on. */
// ==== thornswood events register ====
(function () {
  'use strict';
  var g = globalThis, fs = require('fs'), path = require('path'), crypto = require('crypto');
  var settings = mp.getServerSettings() || {};
  var file = path.join(settings.privDir || 'private', 'events.json');
  var RECEIPT = 'thornswoodEventRewards', VIEW = 'thornswoodEventsView';
  var GOLD = g.__thornswoodDungeonLoot.GOLD_DESC, MOST_PLACES = 80, MOST_GOLD = 100000, COUNCIL_GOLD = 1000, DAY = 86400000;
  var STATES = ['paying', 'pending', 'open', 'done', 'cancelled'];
  var store = { version: 2, events: [], payments: [] }, error = '', stamp = Date.now();
  var viewers = Object.create(null);
  function copy(value) { return JSON.parse(JSON.stringify(value)); }
  function pidOf(actor) { return Number(mp.get(actor, 'profileId')); }
  function validPid(pid) { return Number.isInteger(pid) && pid > 0 && pid <= 2147483647; }
  function str(value, max) { return typeof value === 'string' && value.trim() === value && value.length > 0 && value.length <= max && !/[\u0000-\u001f\u007f]/.test(value); }
  function whole(value, least, most) { return Number.isSafeInteger(value) && value >= least && value <= most; }
  function validId(value) { return typeof value === 'string' && /^e[0-9a-f]{24}$/.test(value); }
  function newId() { return 'e' + crypto.randomBytes(12).toString('hex'); }
  function validDate(value) { return Number.isSafeInteger(value) && value > 0; }
  function validItem(row) { return row === null || !!row && str(row.desc, 160) && str(row.name, 160) && whole(row.count, 1, 1000); }
  function validSpot(row) { return row === null || !!row && str(row.cell, 160) && Array.isArray(row.pos) && row.pos.length === 3 && row.pos.every(Number.isFinite); }
  function validMember(m) { return !!m && validPid(m.pid) && str(m.name, 120) && typeof m.came === 'boolean' && whole(m.place, 0, MOST_PLACES); }
  function validEvent(row) {
    return !!row && validId(row.id) && validPid(row.owner) && str(row.host, 120) && str(row.title, 70) && str(row.place, 100) && str(row.details, 340) &&
      validDate(row.when) && validDate(row.until) && row.until > row.when && whole(row.revision, 0, Number.MAX_SAFE_INTEGER) && STATES.includes(row.state) &&
      typeof row.staff === 'boolean' && whole(row.gold, 0, MOST_GOLD) && whole(row.places, 1, MOST_PLACES) && validItem(row.item) && validSpot(row.spot) &&
      Array.isArray(row.members) && row.members.length <= MOST_PLACES && row.members.every(validMember) &&
      new Set(row.members.map(function (m) { return m.pid; })).size === row.members.length &&
      (row.group === undefined ? row.only === undefined : /^[a-z]{1,20}:[A-Za-z0-9_-]{1,100}$/.test(row.group) && typeof row.only === 'boolean');
  }
  function validPayment(row) {
    return !!row && validId(row.id) && validPid(row.pid) && str(row.title, 70) && whole(row.gold, 0, MOST_GOLD * MOST_PLACES) && validItem(row.item) &&
      (row.gold > 0 || row.item !== null) && ['reward', 'back'].includes(row.kind);
  }
  /*
    ONE TIME, FOR THE RELEASE AFTER 21 DEC 2026: the first register held one
    item for each person and no gold. Deleted in the release after that one.
    A reward it had promised and not finished keeps the event's id, which is
    the id the character's own receipt carries when it did land.
  */
  function fromFirst(data) {
    var next = { version: 2, events: [], payments: [] };
    data.events.forEach(function (e) {
      next.events.push({ id: e.id, owner: e.owner, host: e.host, group: e.group, only: e.only, title: e.title, place: e.place, details: e.details, when: e.when, until: e.when + 3 * 3600000,
        revision: e.revision, state: e.state === 'closed' ? 'done' : e.state, staff: false, gold: 0, places: MOST_PLACES, item: null, spot: null,
        members: e.members.map(function (m) { return { pid: m.pid, name: m.name, came: !!m.reward, place: 0 }; }) });
      e.members.forEach(function (m) {
        if (m.reward && m.reward.state === 'pending') next.payments.push({ id: e.id, pid: m.pid, title: e.title, gold: 0, item: { desc: m.reward.desc, name: m.reward.name, count: m.reward.count }, kind: 'reward' });
      });
    });
    return next;
  }
  function load() {
    try {
      var data = JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '')), first = !!data && data.version === 1 && Array.isArray(data.events);
      if (first) data = fromFirst(data);
      if (!data || data.version !== 2 || !Array.isArray(data.events) || !data.events.every(validEvent) || !Array.isArray(data.payments) || !data.payments.every(validPayment) ||
          new Set(data.events.map(function (e) { return e.id; })).size !== data.events.length) throw Error('Invalid event register');
      if (first) save(data); else store = data;
    } catch (e) { if (e.code !== 'ENOENT') { error = 'The event register cannot be read.'; log('events: ' + e); } }
  }
  function save(next) {
    if (error) return false;
    var text = JSON.stringify(next, null, 2);
    try { fs.mkdirSync(path.dirname(file), {recursive:true}); mp.writeFileWhole(file, text); }
    catch (e) {
      // A thrown publication may have written. Verify before allowing any new edit.
      try { if (fs.readFileSync(file, 'utf8') !== text) throw e; }
      catch (readError) { error = 'The event register could not save. Contact staff.'; log('events: ' + readError); return false; }
    }
    store = next;
    return true;
  }
  function isStaff(pid) { return g.__thornswoodStaffPermissions?g.__thornswoodStaffPermissions.allows(pid,'quests','staff'):!!(g.__thornswoodCommandRoles && g.__thornswoodCommandRoles.staff(pid)); }
  function isCouncil(pid) { return typeof g.__thornswoodIsCouncil === 'function' && g.__thornswoodIsCouncil(pid); }
  // Patrick, U11: a group's event is approved by a Gamemaster or a Loremaster; the Council may too.
  function mayApprove(pid, e) {
    if (!isStaff(pid)) return false;
    if (isCouncil(pid)) return true;
    if (e.staff) return false;
    var facts = typeof g.__thornswoodOwnRoleFacts === 'function' ? g.__thornswoodOwnRoleFacts(pid) : null;
    return !!facts && facts.roles.some(function (name) { return /^(?:Gamemaster|Loremaster)$/i.test(name); });
  }
  /*
    An event of a business, faction or court (office.ts): group is its key, and
    only says it is for the group alone. What a role may do is asked of the
    group each time, and a staff role counts for nothing here.
  */
  function groupsOf(pid, perm) { var office = g.__thornswoodOffice; return office ? office.groupsWith(pid, perm) : []; }
  function inGroup(e, groups) { return !!e.group && groups.some(function (row) { return row.key === e.group; }); }
  function runs(e, pid) { return e.owner === pid || inGroup(e, groupsOf(pid, 'Events')); }
  function actorName(actor) { return String(g.__thornswoodStaff.nameOf(actor) || 'Somebody').trim().slice(0,120) || 'Somebody'; }
  function me(actor, pid, cmd) {
    var staff = g.__thornswoodStaff, roles = g.__thornswoodCommandRoles;
    return staff && (g.__thornswoodPassTrusts?g.__thornswoodPassTrusts(pid):roles&&roles.playtester(pid)) && !staff.unproven(cmd,pid) && validPid(pid) && pidOf(actor) === pid && (mp.get(0,'onlinePlayers') || []).indexOf(actor) >= 0;
  }
  function trusted(pid) {
    var roles = g.__thornswoodCommandRoles;
    return !!(g.__thornswoodPassTrusts ? g.__thornswoodPassTrusts(pid) : roles && roles.playtester(pid));
  }
  function isPast(e) { return e.state === 'done' || e.state === 'cancelled'; }
  function makeView(pid) {
    var allowed = trusted(pid), staff = allowed && isStaff(pid), hosts = allowed ? groupsOf(pid, 'Events') : [], groups = allowed ? groupsOf(pid, 'Read') : [];
    var visible = store.events.filter(function (e) {
      return allowed && (e.state === 'open' && !e.only || staff || inGroup(e, groups) || e.owner === pid || e.members.some(function (m) { return m.pid === pid; }));
    });
    var coming = visible.filter(function (e) { return !isPast(e); }).sort(function (a, b) { return a.when - b.when; });
    var past = visible.filter(isPast).sort(function (a, b) { return b.when - a.when; });
    return { at: ++stamp, profile: pid, now: Date.now(), staff: staff, hosts: hosts, error: error, rows: coming.concat(past).slice(0, 100).map(function (e) {
      var me = e.members.find(function (m) { return m.pid === pid; });
      var row = { id: e.id, revision: e.revision, title: e.title, place: e.place, details: e.details, when: e.when, until: e.until, host: e.host, state: e.state,
        gold: e.gold, places: e.places, item: e.item && { name: e.item.name, count: e.item.count }, staff: e.staff, mine: e.owner === pid || inGroup(e, hosts), joined: !!me, count: e.members.length,
        spot: e.spot && { cell: e.spot.cell, pos: e.spot.pos, map: g.__thornswoodMapLocation ? g.__thornswoodMapLocation(e.spot.cell, e.spot.pos) : null } };
      // Nobody outside a group is shown that it exists (Patrick, 21 Dec 2026): to them it is by the one who sent it in.
      if (e.group && (staff || inGroup(e, groups))) { row.group = e.group; row.only = e.only; row.host = g.__thornswoodOffice.nameOf(e.group) || e.host; }
      if (me && e.state === 'done') { row.came = me.came; row.finished = me.place; }
      if (staff) {
        row.members = e.members.map(function (m) { return { pid: m.pid, name: m.name, came: m.came, place: m.place }; });
        row.item = e.item; row.mayApprove = e.state === 'pending' && mayApprove(pid, e);
      }
      return row;
    }) };
  }
  function show(actor, pid, items) {
    try { var view = makeView(pid); if (items) view.items = items; mp.set(actor, VIEW, view); } catch (e) { log('events: could not send view: ' + e); }
  }
  function online() { return mp.get(0, 'onlinePlayers') || []; }
  function refresh() {
    var active = Object.create(null);
    online().forEach(function (actor) {
      var pid = pidOf(actor);
      if (viewers[actor] === pid) { active[actor] = pid; show(actor, pid); }
    });
    viewers = active;
  }
  function tell(pid, text) { if (text && g.__thornswoodToProfile) g.__thornswoodToProfile(pid, text); }
  function audit(verb, pid, actor, e, who, name, detail) {
    g.__thornswoodStaff.record('event', pid, actorName(actor), who || 0, name || '', verb + ': ' + e.title, 0, Object.assign({ event: e.id, revision: e.revision }, detail || {}));
  }
  var transfers = MERCHANT_TRADING.createQuestTransactions({ mp: mp, property: RECEIPT, log: log, withInventoryMutation: function (actor, change) {
    var merchant = g.__thornswoodMerchantTrade;
    return merchant ? merchant.withQuestInventoryMutation(actor, change) : { ok: false, why: 'unavailable' };
  } });

  /* The ids a character's pack has been changed for, or null when the record cannot be read. */
  function receiptsOf(actor) {
    var prior = mp.get(actor, RECEIPT);
    if (prior == null) return [];
    return Array.isArray(prior) && prior.every(validId) && new Set(prior).size === prior.length ? prior : null;
  }
  function packSaved(actor) { return mp.getSavedInventoryReceipt(actor) === mp.getInventoryReceipt(actor); }
  /* One change of a pack with its id. Ids the register no longer waits on are dropped with it. */
  function move(actor, pid, id, changes) {
    var had = receiptsOf(actor), prior = mp.get(actor, RECEIPT);
    if (!had) return { ok: false, why: 'record' };
    var waits = had.filter(function (x) {
      return store.payments.some(function (p) { return p.pid === pid && p.id === x; }) || store.events.some(function (e) { return e.id === x && e.state === 'paying'; });
    });
    var why = store.payments.concat(store.events).find(function (row) { return row.id === id; });
    if (g.__thornswoodPurse) g.__thornswoodPurse.about(actor, 'Event', why && why.title);
    return transfers.commit(actor, prior == null ? null : prior, waits.concat([id]), changes, function () { return pidOf(actor) === pid && online().indexOf(actor) >= 0; });
  }
  function goldOf(actor) {
    var pack = mp.get(actor, 'inventory'), gold = mp.getIdFromDesc(GOLD);
    return ((pack && pack.entries) || []).reduce(function (n, row) { return row.baseId === gold ? n + (Number(row.count) || 0) : n; }, 0);
  }
  function eventOf(data, id) { return data.events.find(function (row) { return row.id === id; }); }
  function words(p) {
    return [p.gold ? p.gold + ' gold' : '', p.item ? (p.item.count > 1 ? p.item.count + ' ' : '') + p.item.name : ''].filter(Boolean).join(' and ');
  }

  /*
    What is said about an event before it starts: the day before, and ten
    minutes before. Each has an id of its own for the hour it is about, so the
    world's announcements and the site's Discord queue take it once however
    often it is handed over, and an event that is moved is said again. One for
    a group alone is never said: the world and Discord would both hear of it.
  */
  var CALLS = [[DAY, 'Tomorrow at this time: '], [600000, 'In ten minutes: ']], CALL_WINDOW = 600000;
  function reminders() {
    var now = Date.now(), due = [];
    store.events.forEach(function (e) {
      if (e.state === 'open' && !e.only) CALLS.forEach(function (call) {
        var at = e.when - call[0];
        if (now < at || now >= at + CALL_WINDOW || now >= e.when) return;
        due.push({ id: crypto.createHash('sha256').update(e.id + ' ' + e.when + ' ' + call[0]).digest('hex').slice(0, 32), by: e.owner, name: e.host.slice(0, 80),
          text: call[1] + e.title + ', ' + e.place + '.', when: at, banner: true });
      });
    });
    return due;
  }
  function announce() {
    var world = g.__thornswoodStaffWorld, due = reminders();
    if (due.length && world && world.receiveRemote) world.receiveRemote(due);
  }

  /* What waits on somebody's pack, for everybody who is on: the host's gold in, and what is owed out. */
  function settle() {
    if (error || !store.payments.length && !store.events.some(function (e) { return e.state === 'paying' || e.state === 'open' && Date.now() >= e.until && !e.gold && !e.item; })) return;
    var here = Object.create(null), next = copy(store), said = [], changed = false;
    online().forEach(function (actor) { here[pidOf(actor)] = actor; });
    next.events.forEach(function (e) {
      if (e.state === 'open' && Date.now() >= e.until && !e.gold && !e.item) { e.state = 'done'; e.revision++; e.members.forEach(function (m) { m.came = true; }); changed = true; return; }
      var actor = e.state === 'paying' ? here[e.owner] : 0, had = actor ? receiptsOf(actor) : null;
      if (!had || !packSaved(actor)) return;
      changed = true;
      if (had.includes(e.id)) { e.state = 'pending'; e.revision++; said.push([e.owner, 'Your event is with staff for approval. ' + e.gold * e.places + ' gold is held for it.']); }
      else e.state = 'lost';
    });
    next.events = next.events.filter(function (e) { return e.state !== 'lost'; });
    next.payments = next.payments.filter(function (p) {
      var actor = here[p.pid], had = actor ? receiptsOf(actor) : null;
      if (!had || !packSaved(actor)) return true;
      if (had.includes(p.id)) {
        changed = true;
        said.push([p.pid, p.kind === 'back' ? words(p) + ' came back to you from ' + p.title + '.' : 'You have ' + words(p) + ' from ' + p.title + '.']);
        return false;
      }
      var goods = [];
      if (p.gold) goods.push({ item: GOLD, count: p.gold });
      if (p.item) goods.push({ item: p.item.desc, count: p.item.count });
      move(actor, p.pid, p.id, goods);
      return true;
    });
    if (!changed || !save(next)) return;
    said.forEach(function (row) { tell(row[0], row[1]); });
    refresh();
  }

  function rewardItem(query) {
    var look = g.__thornswoodLookups;
    if (!look || !look.searchThings) return null;
    var hit = look.searchThings(query).find(function (r) { return r.desc === query; });
    if (!hit) return null;
    var base = mp.getIdFromDesc(hit.desc), record = mp.lookupEspmRecordById(base);
    // Gold is its own field, with its own rule about who pays it.
    if (!base || base === 15 || !record || !record.record || !['ALCH', 'AMMO', 'ARMO', 'BOOK', 'INGR', 'KEYM', 'LIGH', 'MISC', 'SCRL', 'SLGM', 'WEAP'].includes(String(record.record.type))) return null;
    return hit;
  }
  /* What somebody typed for an event, checked. A string is why it cannot be used. */
  function read(form, actor, pid, staffs) {
    if (!form || typeof form !== 'object' || Array.isArray(form)) return 'That event cannot be read.';
    if (!str(form.title, 70)) return 'Give the event a name.';
    if (!str(form.place, 100)) return 'Say where it is.';
    if (!str(form.details, 340)) return 'Say what happens there.';
    if (!validDate(form.when) || form.when <= Date.now() || form.when > Date.now() + 366 * DAY) return 'Choose a time that is still to come.';
    if (!validDate(form.until) || form.until <= form.when || form.until > form.when + DAY) return 'Choose an end after the start, within a day of it.';
    if (!whole(form.gold, 0, MOST_GOLD)) return 'Choose whole gold, up to ' + MOST_GOLD + ' each.';
    if (!whole(form.places, 1, MOST_PLACES)) return 'Choose from 1 to ' + MOST_PLACES + ' places.';
    var item = null, spot = null;
    if (form.item && staffs) {
      var hit = rewardItem(String(form.item.desc || ''));
      if (!hit || !whole(form.item.count, 1, 1000)) return 'Choose an item and a whole count from 1 to 1000.';
      item = { desc: hit.desc, name: String(hit.name).slice(0, 160), count: form.item.count };
    }
    if (form.here === true) {
      var pos = mp.get(actor, 'pos'), cell = String(mp.get(actor, 'worldOrCellDesc') || '');
      spot = { cell: cell, pos: pos };
      if (!validSpot(spot)) return 'The server cannot tell where you stand.';
    }
    return { title: form.title, place: form.place, details: form.details, when: form.when, until: form.until, gold: form.gold, places: form.places, item: item, spot: spot };
  }
  function create(actor, pid, form, next) {
    var own = !!form && form.staff === true && isStaff(pid);
    if (!own && !(form && groupsOf(pid, 'Events').some(function (row) { return row.key === form.group; }))) return 'Your role may not make events for that group.';
    if (!own && typeof form.only !== 'boolean') return 'Choose who the event is shown to.';
    var made = read(form, actor, pid, own);
    if (typeof made === 'string') return made;
    if (next.events.filter(function (row) { return row.owner === pid && !isPast(row); }).length >= 10) return 'You have ten events coming already.';
    var stake = own ? 0 : made.gold * made.places;
    if (stake > goldOf(actor)) return 'That needs ' + stake + ' gold in your pack: ' + made.gold + ' for each of ' + made.places + ' places.';
    var e = Object.assign({ id: newId(), owner: pid, host: own ? 'Staff' : actorName(actor), revision: 0, staff: own, members: [],
      state: stake ? 'paying' : own && made.gold <= COUNCIL_GOLD ? 'open' : 'pending' }, own ? {} : { group: form.group, only: form.only }, made);
    next.events = next.events.filter(function (row) { return !isPast(row) || row.until > Date.now() - 90 * DAY; }).concat([e]);
    if (!save(next)) return error;
    if (own) audit('create', pid, actor, e);
    if (!stake) return e.state === 'open' ? 'The event is up.' : own ? 'Over ' + COUNCIL_GOLD + ' gold each waits for the Council.' : 'Your event is with staff for approval.';
    // From here settle() reads the pack: the event goes to staff once the gold is out of it and saved.
    var paid = move(actor, pid, e.id, [{ item: GOLD, count: -stake }]);
    if (paid.ok || paid.uncertain) return '';
    var without = copy(store); without.events = without.events.filter(function (row) { return row.id !== e.id; });
    return save(without) ? 'Your pack is busy, so no gold was taken. Send it in again.' : error;
  }
  function pay(next, pid, e, gold, item, kind) { next.payments.push({ id: newId(), pid: pid, title: e.title, gold: gold, item: item, kind: kind }); }
  /* Staff say who came. Each is owed the reward, and the host what is left. */
  function give(next, e, pid, came) {
    if (!Array.isArray(came) || came.some(function (row) { return !Array.isArray(row) || !e.members.some(function (m) { return m.pid === row[0]; }) || !whole(row[1], 0, MOST_PLACES); }) ||
        new Set(came.map(function (row) { return row[0]; })).size !== came.length) return 'Choose who came from the sign-ups.';
    if ((e.gold || e.item) && came.some(function (row) { return row[0] === pid; })) return 'Another staff member must give your reward.';
    came.forEach(function (row) {
      var m = e.members.find(function (one) { return one.pid === row[0]; });
      m.came = true; m.place = row[1];
      if (e.gold || e.item) pay(next, m.pid, e, e.gold, e.item, 'reward');
    });
    giveBack(next, e, came.length);
    e.state = 'done';
    return '';
  }
  /* What is still on its way to somebody, for their Purse page. */
  function owed(pid) { return store.payments.filter(function (p) { return p.pid === pid && p.gold; }).map(function (p) { return { gold: p.gold, from: p.title }; }); }
  function giveBack(next, e, given) {
    var left = e.staff ? 0 : e.gold * (e.places - given);
    if (left > 0) pay(next, e.owner, e, left, null, 'back');
  }
  function command(actor, pid, cmd) {
    if (!me(actor, pid, cmd)) return;
    viewers[actor] = pid;
    var line = String(cmd.text || '');
    if (line.length > 4000 || line.indexOf('/event-v1 ') !== 0) return;
    var payload;
    try { payload = JSON.parse(line.slice(10)); } catch (e) { return; }
    if (!Array.isArray(payload) || typeof payload[0] !== 'string') return;
    var verb = payload[0], staff = isStaff(pid), next = copy(store), e = null, answer = '';
    if (verb === 'view') { show(actor, pid); return; }
    if (error) { tell(pid, error); show(actor, pid); return; }
    if (verb === 'items' && staff) {
      var look = g.__thornswoodLookups;
      show(actor, pid, look && look.searchThings ? look.searchThings(String(payload[1] || '').slice(0, 80)).filter(function (row) { return !!rewardItem(row.desc); }).slice(0, 20) : []);
      return;
    }
    if (verb === 'create') { answer = create(actor, pid, payload[1], next); tell(pid, answer); refresh(); settle(); return; }
    e = eventOf(next, payload[1]);
    if (verb === 'goto' && staff && e && e.spot) { g.__thornswoodStaff.goToSpot(cmd, pid, actor, { desc: e.spot.cell, pos: e.spot.pos, rot: [0, 0, 0] }, e.place); return; }
    if (!e || !Number.isSafeInteger(payload[2]) || e.revision !== payload[2]) { tell(pid, 'The event has changed. Look again and press once more.'); show(actor, pid); return; }
    var member = e.members.find(function (m) { return m.pid === pid; }), now = Date.now(), waits = e.state === 'pending' || e.state === 'open';
    if (verb === 'signup' && e.state === 'open' && e.until > now && !member && (!e.only || staff || inGroup(e, groupsOf(pid, 'Read')))) {
      if (e.members.length >= e.places) answer = 'Every place is taken.';
      else { e.members.push({ pid: pid, name: actorName(actor), came: false, place: 0 }); answer = 'You are going to ' + e.title + '.'; }
    }
    else if (verb === 'withdraw' && e.state === 'open' && member) { e.members = e.members.filter(function (m) { return m.pid !== pid; }); answer = 'You are not going to ' + e.title + '.'; }
    else if (verb === 'approve' && e.state === 'pending' && e.until > now && mayApprove(pid, e)) { e.state = 'open'; answer = 'Approved.'; tell(e.owner, e.title + ' is approved.'); }
    else if (verb === 'start' && staff && e.state === 'open' && e.when > now) { e.until = now + (e.until - e.when); e.when = now; answer = 'Started.'; }
    else if (verb === 'edit' && waits && (staff || e.state === 'pending' && runs(e, pid))) {
      var made = read(payload[3], actor, pid, staff), running = e.when <= now;
      if (running && payload[3]) made = read(Object.assign({}, payload[3], { when: now + 1000 }), actor, pid, staff);
      if (typeof made === 'string') { tell(pid, made); show(actor, pid); return; }
      if (running) made.when = e.when;
      // The host's gold is held already, so what each gets and how many places stay as they were paid for.
      if (!e.staff) { made.gold = e.gold; made.places = e.places; }
      if (made.places < e.members.length) made.places = e.members.length;
      if (!staff) made.item = e.item;
      if (!made.spot && made.place === e.place) made.spot = e.spot;
      if (e.staff && made.gold > COUNCIL_GOLD && made.gold > e.gold) e.state = 'pending';
      Object.assign(e, made); answer = 'Saved.';
    }
    else if (verb === 'cancel' && waits && (staff || runs(e, pid))) { giveBack(next, e, 0); e.state = 'cancelled'; answer = 'Cancelled.'; }
    else if (verb === 'reward' && staff && e.state === 'open' && e.when <= now) {
      var why = give(next, e, pid, payload[3]);
      if (why) { tell(pid, why); show(actor, pid); return; }
      answer = 'Done. Anybody away gets theirs when they are next on.';
    }
    else { tell(pid, 'That cannot be done with this event now.'); show(actor, pid); return; }
    e.revision++;
    if (!save(next)) answer = error;
    else if (staff && !['signup', 'withdraw'].includes(verb)) audit(verb, pid, actor, e, 0, '', verb === 'reward' ? { gold: e.gold, item: e.item && e.item.desc, came: payload[3].map(function (row) { return row[0]; }) } : {});
    tell(pid, answer); refresh(); settle();
  }
  try { mp.makeProperty(RECEIPT,{isVisibleByOwner:false,isVisibleByNeighbors:false,updateOwner:'',updateNeighbor:''}); }catch(e){log('events: hidden reward property: '+e);}
  try { mp.makeProperty(VIEW,{isVisibleByOwner:true,isVisibleByNeighbors:false,updateOwner:
    '(function(){try{var d=ctx.value,st=ctx.state;if(!d||!st||st.thornswoodEventsAt===d.at)return;st.thornswoodEventsAt=d.at;ctx.sp.browser.executeJavaScript("if(window.thornswoodMenu)window.thornswoodMenu.setEvents("+JSON.stringify(d)+")");}catch(e){ctx.sp.printConsole("Event view delivery failed: "+e);}})();',updateNeighbor:''}); }catch(e){log('events: view property: '+e);}
  if (g.__thornswoodEvents && g.__thornswoodEvents.shutdown) g.__thornswoodEvents.shutdown();
  load();
  if (typeof g.__thornswoodRelease==='function') g.__thornswoodRelease('events',function(who){
    if(error)return {saved:false,counts:{}};
    var next=copy(store),counts={events:0,signups:0,payments:0};
    next.events=next.events.filter(function(e){
      if(who.profile(e.owner)){counts.events++;return false;}
      var before=e.members.length;e.members=e.members.filter(function(m){return !who.profile(m.pid);});
      counts.signups+=before-e.members.length;
      if(before!==e.members.length)e.revision++;
      return true;
    });
    next.payments=next.payments.filter(function(p){if(!who.profile(p.pid))return true;counts.payments++;return false;});
    return {saved:JSON.stringify(next)===JSON.stringify(store)||save(next),counts:counts};
  });
  // Somebody comes on at any moment, and a pack is saved some seconds after it changes.
  var timer=setInterval(function(){try{announce();settle();}catch(e){log('events: could not settle: '+e);}},5000);
  g.__thornswoodEvents={command:command,view:makeView,refresh:refresh,settle:settle,reminders:reminders,owed:owed,shutdown:function(){clearInterval(timer);transfers.shutdown();}};
})();
// ==== end thornswood events register ====
