// ==== thornswood pack window ====
/*
  ============================================================================
  SKYRIM'S OWN WINDOW ON WHAT THE SERVER KEEPS (#10249).

  Patrick, 24 December 2026: any storage at all and any body at all opens in
  the normal Skyrim menu, a hold's drop box included. The trade panel is the
  only one that stays ours. docs/DECIDED.md has the rule.

  People's storage is a real container and needs nothing here. Three things
  are not: what a dungeon chest and a body still hold is the dungeon ledger's
  (dungeon-loot.ts), and what is in a drop box is the property register's
  (property.ts). Those records stay the truth. This block puts what one of
  them says into a container as somebody opens it, and hands every take and
  put to the block whose record it is, before the engine moves anything:

    fill      what the opener may see, and who answers for it (hooks)
    onTake    a take out of one, from mp.onTakeItem (cuffs.ts)
    onPut     a put into one, from mp.onPutItem
    closed    the window shut, from Papyrus SkympOnActivateClose, which the
              engine raises on the container (fork, MpObjectReference
              Activate) when the client says so

  A hook answers a take or a put with nothing to let the engine move it, or
  false to refuse it. The engine sends a refused pack back by itself.

  TWO KINDS OF CONTAINER.
    a real one   a dungeon chest, an urn, a cupboard. People may leave things
                 of their own in it, so what was put in for the ledger is kept
                 on the chest (SHOWN_PROPERTY) in the same save as its
                 contents, and unshow takes out that and nothing else.
    a window     a container of the server's own with a model nobody can see
                 or press (ThornswoodPackWindow), one beside each body, since
                 Skyrim's window needs a container and a body's own pack is
                 the gear it is wearing. It stands from the death on, so every
                 game near has it before anybody presses.

  ONE PERSON AT A TIME, as for every container: the engine opens one for one
  person and nobody else until they close it or walk off (occupant). Nothing
  is written into a container somebody else has open.
*/
(function () {
  'use strict';
  if (typeof mp === 'undefined' || !mp) { return; }
  var g = (typeof globalThis !== 'undefined') ? globalThis : this;
  var WINDOW_DESC = '688e6e:Thornswood-Content.esp';
  var SHOWN_PROPERTY = 'thornswoodShownLoot';
  var OPEN_AGAIN = 'What is in it has changed. Open it again.';
  // Further than this from what it belongs to, a window is moved to it.
  var BESIDE = 128;

  function wlog() {
    var a = ['[pack window]'];
    for (var i = 0; i < arguments.length; i++) { a.push(arguments[i]); }
    console.log(a.join(' '));
  }
  try {
    mp.makeProperty(SHOWN_PROPERTY, { isVisibleByOwner: false, isVisibleByNeighbors: false, updateOwner: '', updateNeighbor: '' });
  } catch (e) { /* made by an earlier load. harmless. */ }

  // Who has which container open and what answers for it. In memory only: a
  // reload forgets it, and a take from a window still open then is refused.
  var open = {};
  // The window the server itself is opening right now (openWindow).
  var opening = 0;
  var titled = {};

  function self(id) { return { type: 'form', desc: mp.getDescFromId(id) }; }
  function call(fn, id, args) { return mp.callPapyrusFunction('method', 'ObjectReference', fn, self(id), args); }
  function entriesOf(id) {
    var inv = mp.get(id, 'inventory');
    return JSON.parse(JSON.stringify((inv && inv.entries) || []));
  }

  /* Somebody other than this person has it open now, by the engine's own answer. */
  function heldByAnother(refrId, actorId) {
    var by = Number(mp.get(refrId, 'occupant')) || 0;
    return by > 0 && by !== Number(actorId);
  }

  /* A stack with nothing on it but its kind and count, as loot is put in. */
  function plain(entry) {
    return !!entry && Object.keys(entry).every(function (k) { return k === 'baseId' || k === 'count'; });
  }

  // ------------------------------------------------ a real container --

  function shownOf(refrId) {
    var v = null;
    try { v = mp.get(refrId, SHOWN_PROPERTY); } catch (e) { v = null; }
    return v && typeof v === 'object' && v.goods && typeof v.goods === 'object' ? v.goods : null;
  }

  /* What was put in for the ledger comes out again; what people left stays. */
  function unshow(refrId) {
    var shown = shownOf(refrId);
    if (!shown) { return; }
    var entries = entriesOf(refrId);
    Object.keys(shown).forEach(function (desc) {
      var baseId = Number(mp.getIdFromDesc(desc)) || 0;
      var left = Number(shown[desc]) || 0;
      for (var i = entries.length - 1; i >= 0 && left > 0; i--) {
        if (entries[i].baseId !== baseId || !plain(entries[i])) { continue; }
        var n = Math.min(left, Number(entries[i].count) || 0);
        entries[i].count -= n;
        left -= n;
        if (!(entries[i].count > 0)) { entries.splice(i, 1); }
      }
    });
    mp.set(refrId, 'inventory', { entries: entries });
    mp.set(refrId, SHOWN_PROPERTY, null);
  }

  /*
    The ledger's goods into a real container, for the person opening it:
    [{ desc, count }]. Nobody's goods are stolen goods, so a chest a faction
    owns in the record is nobody's from here on.
  */
  function show(refrId, actorId, goods, hooks) {
    unshow(refrId);
    var shown = {}, entries = entriesOf(refrId);
    goods.forEach(function (it) {
      var baseId = Number(mp.getIdFromDesc(it.desc)) || 0;
      var n = Math.floor(Number(it.count)) || 0;
      if (!baseId || !(n > 0)) { return; }
      shown[it.desc] = (shown[it.desc] || 0) + n;
      var stack = entries.filter(function (e) { return e.baseId === baseId && plain(e); })[0];
      if (stack) { stack.count += n; } else { entries.push({ baseId: baseId, count: n }); }
    });
    if (mp.get(refrId, 'owner') !== 0) { mp.set(refrId, 'owner', 0); }
    mp.set(refrId, 'inventory', { entries: entries });
    mp.set(refrId, SHOWN_PROPERTY, { goods: shown });
    open[refrId] = Object.assign({ actor: Number(actorId) }, hooks);
  }

  /* The name in its window's title and under the crosshair. Saved with it, so it is given once a start. */
  function title(refrId, name) {
    if (titled[refrId] === name) { return; }
    call('SetDisplayName', refrId, [name, true]);
    titled[refrId] = name;
  }

  /* A take from a real container: how much of it is the ledger's, asked of the hook. */
  function takeShown(refrId, actorId, shown, baseId, count, entry) {
    if (!plain(entry)) { return undefined; }
    var desc = String(mp.getDescFromId(baseId) || '');
    var key = Object.keys(shown).filter(function (d) { return d.toLowerCase() === desc.toLowerCase(); })[0];
    var n = key ? Math.min(Number(shown[key]) || 0, Number(count) || 0) : 0;
    if (!(n > 0)) { return undefined; }
    var w = open[refrId];
    if (!w || w.actor !== Number(actorId)) { say(actorId, OPEN_AGAIN); return false; }
    if (w.take(key, n) === false) { return false; }
    var next = Object.assign({}, shown);
    next[key] -= n;
    if (!(next[key] > 0)) { delete next[key]; }
    mp.set(refrId, SHOWN_PROPERTY, { goods: next });
    return undefined;
  }

  // ------------------------------------------- a window of the server's --

  function isWindow(refrId) {
    if (!(Number(refrId) >= 0xff000000)) { return false; }
    try { return String(mp.get(refrId, 'baseDesc') || '').toLowerCase() === WINDOW_DESC.toLowerCase(); }
    catch (e) { return false; }
  }

  function besideNow(id, besideId) {
    if (String(mp.get(id, 'worldOrCellDesc')) !== String(mp.get(besideId, 'worldOrCellDesc'))) { return false; }
    var a = mp.get(id, 'pos'), b = mp.get(besideId, 'pos');
    var d = a.map(function (v, i) { return v - b[i]; });
    return d[0] * d[0] + d[1] * d[1] + d[2] * d[2] <= BESIDE * BESIDE;
  }

  /* A window beside this, by this name. Answers its descriptor, or '' when it could not be placed. */
  function place(besideId, name) {
    var base = idOf(WINDOW_DESC);
    if (!base) { wlog('the window record is not in the load order'); return ''; }
    var id = 0;
    try {
      id = mp.place(base) >>> 0;
      call('MoveTo', id, [self(besideId), 0, 0, 0, false]);
      call('SetDisplayName', id, [String(name), true]);
      return String(mp.getDescFromId(id));
    } catch (e) {
      wlog('could not place one beside', Number(besideId).toString(16) + ':', e);
      if (id) { remove(id); }
      return '';
    }
  }
  function remove(id) {
    delete open[id];
    if (!isWindow(id)) { return; }
    try { call('Delete', id, []); } catch (e) { wlog('could not take', Number(id).toString(16), 'away:', e); }
  }

  /*
    What this person may see, into a container that holds nothing else, and
    who answers for it. entries is written as mp.get(id, 'inventory') has it.
    Answers false when somebody else has it open.
  */
  function fill(refrId, actorId, entries, hooks) {
    if (heldByAnother(refrId, actorId)) { return false; }
    mp.set(refrId, 'inventory', { entries: entries });
    open[refrId] = Object.assign({ actor: Number(actorId), whole: true }, hooks);
    return true;
  }

  /* So many more, or fewer, of one stack in a container that holds only the server's record. */
  function adjust(refrId, entry, by) {
    var mark = stackMark(entry), entries = entriesOf(refrId);
    var stack = entries.filter(function (e) { return stackMark(e) === mark; })[0];
    if (stack) { stack.count += by; } else { stack = Object.assign({}, entry, { count: by }); entries.push(stack); }
    mp.set(refrId, 'inventory', { entries: entries.filter(function (e) { return e.count > 0; }) });
  }

  /* A window opened for somebody who pressed what it stands beside. */
  function openWindow(id, besideId, actorId, entries, hooks) {
    if (!isWindow(id)) { return false; }
    if (!besideNow(id, besideId)) { call('MoveTo', id, [self(besideId), 0, 0, 0, false]); }
    if (!fill(id, actorId, entries, hooks)) { return false; }
    opening = id;
    try { call('Activate', id, [self(actorId), false]); } finally { opening = 0; }
    return true;
  }

  /*
    From mp.onActivate, before anything else: a window opens for the server
    and for nobody else. null for everything that is not one.
  */
  function pressed(refrId) {
    if (!isWindow(refrId)) { return null; }
    return opening === Number(refrId);
  }

  // ------------------------------------------------- what the engine says --

  /*
    A fault refuses the move. guard() lets an event go on when its handler
    throws, and here that would hand out goods no record says are gone.
  */
  function safely(fn) {
    return function (refrId, actorId) {
      try { return fn.apply(null, arguments); }
      catch (e) {
        wlog('a move at', Number(refrId).toString(16), 'was refused:', (e && e.stack) || e);
        refuse(actorId);
        return false;
      }
    };
  }

  function onTake(refrId, actorId, baseId, count, entry) {
    var shown = shownOf(refrId);
    if (shown) { return takeShown(refrId, actorId, shown, baseId, count, entry); }
    var w = open[refrId];
    if (!w) { return whole(refrId) ? refuse(actorId) : undefined; }
    if (!w.whole) { return undefined; }
    return w.actor === Number(actorId) ? w.take(entry, count) : false;
  }
  function onPut(refrId, actorId, baseId, count, entry) {
    var w = open[refrId];
    if (!w) { return whole(refrId) ? refuse(actorId) : undefined; }
    if (!w.whole) { return undefined; }
    return w.actor === Number(actorId) ? w.put(entry, count) : false;
  }
  function refuse(actorId) { say(actorId, OPEN_AGAIN); return false; }

  /* Holds the server's record and nothing of anybody's own: a window, or a drop box. */
  function whole(refrId) {
    if (isWindow(refrId)) { return true; }
    var prop = g.__thornswoodProperty;
    return !!(prop && prop.isDropBox && prop.isDropBox(refrId));
  }

  function closed(refrId, actorId) {
    var w = open[refrId];
    if (!w || w.actor !== Number(actorId)) { return; }
    delete open[refrId];
    // What one person was shown is not left in it for the next game that comes near.
    if (w.whole) { mp.set(refrId, 'inventory', { entries: [] }); }
    if (w.closed) { w.closed(); }
  }
  mp['onPapyrusEvent:SkympOnActivateClose'] = guard('onPapyrusEvent:SkympOnActivateClose', function (refrId, who) {
    var desc = who && typeof who === 'object' ? String(who.desc || '') : '';
    var actorId = desc ? Number(mp.getIdFromDesc(desc)) || 0 : 0;
    if (actorId) { closed(Number(refrId), actorId); }
    return true;
  });

  g.__thornswoodPackWindow = {
    WINDOW_DESC: WINDOW_DESC, SHOWN_PROPERTY: SHOWN_PROPERTY,
    heldByAnother: heldByAnother, plain: plain, show: show, unshow: unshow,
    isWindow: isWindow, place: place, remove: remove, fill: fill, adjust: adjust, title: title, openWindow: openWindow,
    pressed: pressed, onTake: safely(onTake), onPut: safely(onPut), closed: closed
  };
})();
// ==== end thornswood pack window ====
