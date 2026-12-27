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
  (property.ts). Those records stay the truth. This block has the engine show
  what one of them says to whoever presses, and hands every take and put to
  the block whose record it is, before the engine moves anything:

    show      what the one who pressed may see, and who answers for it (hooks)
    onTake    a take of something shown, from mp.onTakeItem (cuffs.ts)
    onPut     a put, from mp.onPutItem
    closed    the window shut, from Papyrus SkympOnActivateClose, which the
              engine raises on the container (fork, MpObjectReference
              Activate) when the client says so

  A hook answers a take or a put with nothing to let the engine move it, or
  false to refuse it. The engine sends a refused pack back by itself.

  SHOWN, NOT PUT IN. The goods are never in the container: goodsShown (fork,
  MpObjectReference::SetGoodsShownTo) adds them to what one person sees in it
  as it opens, and a yes from the hook puts them in the pack. So any number of
  people can look in one at once, each sees what is theirs to take, whoever
  crashes with it open holds nobody up, and what somebody leaves in a dungeon
  chest of their own is a thing apart. Two people who go for the same thing
  both ask the record, and the second is told it has gone.

  A body needs a container for its window, since its own pack is the gear it is
  wearing. Beside each stands one of the server's own with a model nobody can
  see or press (ThornswoodPackWindow), from the death on, so every game near
  has it before anybody presses.
*/
(function () {
  'use strict';
  if (typeof mp === 'undefined' || !mp) { return; }
  var g = (typeof globalThis !== 'undefined') ? globalThis : this;
  var WINDOW_DESC = '688e6e:Thornswood-Content.esp';
  var OPEN_AGAIN = 'What is in it has changed. Open it again.';
  // Further than this from what it belongs to, a window is moved to it.
  var BESIDE = 128;

  function wlog() {
    var a = ['[pack window]'];
    for (var i = 0; i < arguments.length; i++) { a.push(arguments[i]); }
    console.log(a.join(' '));
  }

  // What answers for what each person is shown, by container and then by
  // person. In memory only: a reload forgets it, and a take from a window
  // still open then is refused.
  var open = {};
  // The window the server itself is opening right now (openWindow), and for whom.
  var opening = null;
  var titled = {};

  function self(id) { return { type: 'form', desc: mp.getDescFromId(id) }; }
  function call(fn, id, args) { return mp.callPapyrusFunction('method', 'ObjectReference', fn, self(id), args); }
  function hooksOf(refrId, actorId) { return open[refrId] && open[refrId][actorId]; }
  function forget(refrId, actorId) {
    if (!open[refrId]) { return; }
    delete open[refrId][actorId];
    if (!Object.keys(open[refrId]).length) { delete open[refrId]; }
  }

  /*
    What this person sees in the container besides what it holds, written as
    mp.get(id, 'inventory') has entries, and who answers for it. Called while
    the press is being answered: the engine sends it as the container opens.
  */
  function show(refrId, actorId, entries, hooks) {
    mp.set(refrId, 'goodsShown', { actor: Number(actorId), entries: entries });
    if (!open[refrId]) { open[refrId] = {}; }
    open[refrId][actorId] = hooks;
  }

  /* So many more, or fewer, of one stack that this person is shown. */
  function adjust(refrId, actorId, entry, by) {
    var row = mp.get(refrId, 'goodsShown').filter(function (r) { return r.actor === Number(actorId); })[0];
    var entries = row ? row.entries : [], mark = stackMark(entry);
    var stack = entries.filter(function (e) { return stackMark(e) === mark; })[0];
    if (stack) { stack.count += by; } else { entries.push(Object.assign({}, entry, { count: by })); }
    mp.set(refrId, 'goodsShown', { actor: Number(actorId), entries: entries.filter(function (e) { return e.count > 0; }) });
  }

  /* The name in its window's title and under the crosshair. Saved with it, so it is given once a start. */
  function title(refrId, name) {
    if (titled[refrId] === name) { return; }
    call('SetDisplayName', refrId, [name, true]);
    titled[refrId] = name;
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

  /* A window opened for somebody who pressed what it stands beside. */
  function openWindow(id, besideId, actorId, entries, hooks) {
    if (!besideNow(id, besideId)) { call('MoveTo', id, [self(besideId), 0, 0, 0, false]); }
    opening = { id: Number(id), actor: Number(actorId), entries: entries, hooks: hooks };
    try { call('Activate', id, [self(actorId), false]); } finally { opening = null; }
  }

  /*
    From mp.onActivate, before anything else. A press shows only what its own
    answer says, so what the last one showed this person is forgotten, as the
    engine forgets it. A window opens for the server and for nobody else: true
    or false for one, and null for everything that is not one.
  */
  function pressed(refrId, actorId) {
    forget(refrId, actorId);
    if (!isWindow(refrId)) { return null; }
    if (!opening || opening.id !== Number(refrId) || opening.actor !== Number(actorId)) { return false; }
    show(refrId, actorId, opening.entries, opening.hooks);
    return true;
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
        return refuse(actorId);
      }
    };
  }
  function refuse(actorId) { say(actorId, OPEN_AGAIN); return false; }

  /* shown is the engine's word that this is something shown, not something the container holds. */
  function onTake(refrId, actorId, entry, count, shown) {
    if (!shown) { return undefined; }
    var hooks = hooksOf(refrId, actorId);
    return hooks ? hooks.take(entry, count) : refuse(actorId);
  }
  function onPut(refrId, actorId, entry, count) {
    var hooks = hooksOf(refrId, actorId);
    if (hooks && hooks.put) { return hooks.put(entry, count); }
    return holdsNothing(refrId) ? refuse(actorId) : undefined;
  }

  /* A window or a drop box: whatever is put in is for its record, and nothing may lie in it. */
  function holdsNothing(refrId) {
    if (isWindow(refrId)) { return true; }
    var prop = g.__thornswoodProperty;
    return !!(prop && prop.isDropBox && prop.isDropBox(refrId));
  }

  function closed(refrId, actorId) {
    var hooks = hooksOf(refrId, actorId);
    forget(refrId, actorId);
    if (hooks && hooks.closed) { hooks.closed(); }
  }
  mp['onPapyrusEvent:SkympOnActivateClose'] = guard('onPapyrusEvent:SkympOnActivateClose', function (refrId, who) {
    var desc = who && typeof who === 'object' ? String(who.desc || '') : '';
    var actorId = desc ? Number(mp.getIdFromDesc(desc)) || 0 : 0;
    if (actorId) { closed(Number(refrId), actorId); }
    return true;
  });

  g.__thornswoodPackWindow = {
    WINDOW_DESC: WINDOW_DESC,
    show: show, adjust: adjust, title: title,
    isWindow: isWindow, place: place, remove: remove, openWindow: openWindow,
    pressed: pressed, onTake: safely(onTake), onPut: safely(onPut), closed: closed
  };
})();
// ==== end thornswood pack window ====
