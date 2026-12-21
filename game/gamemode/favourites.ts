// ==== thornswood favourites ====
/*
  FAVOURITES ARE KEPT ON THE CHARACTER (#9059).

  WHAT THE CHARACTER FORGOT. Skyrim keeps which items, spells and shouts are
  favourites on the save: an item's mark on its inventory entry, a spell's
  or shout's in the game's magic favourites. Every spawn here starts from a
  throwaway save, so the Favorites menu came up empty at every login. That
  is the cause, and this block keeps them on the character, on the server,
  as the map markers block keeps the markers found:

    favs    every favourite of this character, by desc, with when.

  WHERE ONE COMES FROM. Only the client's game sees a favourite marked or
  taken off. The front plugin reads the game's favourites (getFavorites,
  fork, #9059) as the Inventory, Magic or Favorites menu opens and again as
  it closes, and sends what changed as one /favs line: "+<desc>" for each
  marked, "-<desc>" for each taken off, each desc URI encoded, since a
  plugin's name can hold a space. The server keeps a "+" only for an item
  the character holds in the pack it keeps, or for a spell or a shout in its
  own load order, so a line typed by hand or a modified client can add
  nothing the character could not mark. The game itself checks a spell or
  shout is known before it puts one back (setFavorited).

  AT ARRIVAL an item favourite whose item the character no longer holds is
  dropped, as the game drops the mark when the item leaves the pack, and
  SHOW_PROPERTY hands the owner's game every favourite left under a new
  stamp. Its script marks each one as soon as the game takes it: an item
  once the pack holds it, a spell or shout once it is known.
*/
(function () {
  'use strict';
  var g = (typeof globalThis !== 'undefined') ? globalThis : this;

  var FAVS_PROPERTY = 'thornswoodFavorites';
  var SHOW_PROPERTY = 'thornswoodFavoritesShow';
  // The record types a spell or a shout is, the favourites the magic menu keeps.
  var MAGIC = ['SPEL', 'SHOU'];

  function flog() {
    var a = Array.prototype.slice.call(arguments);
    a.unshift('[favourites]');
    console.log(a.join(' '));
  }
  function own(o, k) { return !!o && Object.prototype.hasOwnProperty.call(o, k); }
  function hex(id) { return (Number(id) >>> 0).toString(16); }
  function personOf(id) {
    try { return Number(mp.get(id, 'profileId')) > 0; } catch (e) { return false; }
  }
  function idOfDesc(desc) {
    try { return Number(mp.getIdFromDesc(String(desc))) || 0; } catch (e) { return 0; }
  }
  function descOf(id) {
    try { return String(mp.getDescFromId(Number(id) || 0) || ''); } catch (e) { return ''; }
  }
  // The record type of the form with this id in this load order, or ''.
  function typeOf(id) {
    try {
      var found = mp.lookupEspmRecordById(Number(id) >>> 0);
      return String((found && found.record && found.record.type) || '');
    } catch (e) { return ''; }
  }
  function isMagic(id) { return MAGIC.indexOf(typeOf(id)) >= 0; }
  // Whether the pack the server keeps for this character holds the item.
  function holds(actorId, id) {
    var inv = null;
    try { inv = mp.get(actorId, 'inventory'); } catch (e) { inv = null; }
    var entries = (inv && Array.isArray(inv.entries)) ? inv.entries : [];
    for (var i = 0; i < entries.length; i++) {
      if (entries[i] && (Number(entries[i].baseId) >>> 0) === (id >>> 0) && Number(entries[i].count) > 0) { return true; }
    }
    return false;
  }

  // -------------------------------------------------- the character's own --
  function read(actorId) {
    var rec = null;
    try { rec = mp.get(actorId, FAVS_PROPERTY); } catch (e) { rec = null; }
    if (!rec || typeof rec !== 'object') { rec = {}; }
    return { favs: (rec.favs && typeof rec.favs === 'object') ? rec.favs : {} };
  }
  function write(actorId, rec) {
    try { mp.set(actorId, FAVS_PROPERTY, rec); }
    catch (e) { flog('could not write the record of', hex(actorId) + ':', e); }
  }

  // ------------------------------------------------------------- the verbs --
  /*
    /favs +<desc> -<desc> ..., from the front plugin as one of the menus
    closes. Answers what was decided for each, for the log and the tests:
    { '<desc>': 'kept' | 'known' | 'dropped' | 'not kept' | why refused }.
    Nothing is said to the person: the game already shows the change.
  */
  function changed(actorId, words) {
    var id = Number(actorId) || 0;
    var said = {};
    if (!id || !personOf(id)) { return said; }
    var rec = read(id);
    var dirty = false;
    for (var i = 0; i < words.length; i++) {
      var w = String(words[i] || '');
      var sign = w.charAt(0);
      if (sign !== '+' && sign !== '-') { continue; }
      var raw = '';
      try { raw = decodeURIComponent(w.slice(1)); } catch (e) { raw = ''; }
      var formId = raw ? idOfDesc(raw) : 0;
      var desc = formId ? descOf(formId) : '';
      if (!desc) { said[raw || w] = 'not a form here'; continue; }
      if (sign === '-') {
        if (own(rec.favs, desc)) { delete rec.favs[desc]; dirty = true; said[desc] = 'dropped'; }
        else { said[desc] = 'not kept'; }
        continue;
      }
      if (own(rec.favs, desc)) { said[desc] = 'known'; continue; }
      if (!isMagic(formId) && !holds(id, formId)) {
        flog(hex(id), 'marked', desc, 'a favourite, but its pack does not hold it; not kept');
        said[desc] = 'not held';
        continue;
      }
      rec.favs[desc] = Date.now();
      dirty = true;
      said[desc] = 'kept';
    }
    if (dirty) { write(id, rec); }
    return said;
  }

  /*
    Somebody has come into the world (the character block's arrival): their
    game was started from a throwaway save. An item favourite whose item has
    left the pack is dropped, and the game is shown every favourite left,
    under a new stamp. By desc, which the script finds in its own game,
    never the raw id (#6245).
  */
  function arrival(actorId) {
    var id = Number(actorId) || 0;
    if (!id || !personOf(id)) { return; }
    var rec = read(id);
    var show = [];
    var dirty = false;
    for (var desc in rec.favs) {
      if (!own(rec.favs, desc)) { continue; }
      var formId = idOfDesc(desc);
      if (!formId) { continue; }
      if (!isMagic(formId) && !holds(id, formId)) { delete rec.favs[desc]; dirty = true; continue; }
      show.push(desc);
    }
    if (dirty) { write(id, rec); }
    try { mp.set(id, SHOW_PROPERTY, { at: Date.now(), favs: show }); }
    catch (e) { flog('could not show', hex(id), 'their favourites:', e); }
  }

  /*
    updateOwner runs every frame. A new stamp starts a list of what is still
    to mark, in ctx.state; each frame marks what the game takes now
    (setFavorited answers false for an item the pack does not hold yet and a
    spell not known yet) and keeps the rest. Nothing is marked while one of
    the menus that show favourites is open, so a change made there is the
    person's. Without the engine call (a client before its pin) nothing is
    done.
  */
  function showScript() {
    return [
      '(function(){',
      '  var v = ctx.value;',
      '  if (!v || !v.at || !Array.isArray(v.favs)) { return; }',
      '  var st = ctx.state;',
      '  var sp = ctx.sp;',
      '  if (!st || typeof sp.setFavorited !== "function" || !sp.Game.getPlayer()) { return; }',
      '  if (st.thornswoodFavoritesAt !== v.at) {',
      '    st.thornswoodFavoritesAt = v.at;',
      '    st.thornswoodFavoritesLeft = v.favs.slice();',
      '  }',
      '  var left = st.thornswoodFavoritesLeft;',
      '  if (!left || !left.length) { return; }',
      '  if (sp.Ui.isMenuOpen("InventoryMenu") || sp.Ui.isMenuOpen("MagicMenu") || sp.Ui.isMenuOpen("FavoritesMenu")) { return; }',
      '  var formOf = ' + clientFormOfDesc() + ';',
      '  var still = [];',
      '  for (var i = 0; i < left.length; i++) {',
      '    var form = null;',
      '    try { form = formOf(sp, left[i]); } catch (e) { form = null; }',
      '    if (!form) { continue; }',
      '    var done = false;',
      '    try { done = sp.setFavorited(form.getFormID(), true); } catch (e) { done = true; sp.printConsole("favourites: could not mark " + left[i] + ": " + e); }',
      '    if (!done) { still.push(left[i]); }',
      '  }',
      '  st.thornswoodFavoritesLeft = still;',
      '})();'
    ].join('\n');
  }

  // ------------------------------------------------------------ register --
  try {
    // The server's own record: nobody's client reads it.
    mp.makeProperty(FAVS_PROPERTY, {
      isVisibleByOwner: false, isVisibleByNeighbors: false,
      updateOwner: '', updateNeighbor: ''
    });
  } catch (e) {
    // already made by a previous load
  }
  try {
    mp.makeProperty(SHOW_PROPERTY, {
      isVisibleByOwner: true, isVisibleByNeighbors: false,
      updateOwner: showScript(), updateNeighbor: ''
    });
  } catch (e) {
    // already made by a previous load; a changed script needs a restart,
    // which a deploy is.
  }

  g.__thornswoodFavourites = {
    FAVS_PROPERTY: FAVS_PROPERTY, SHOW_PROPERTY: SHOW_PROPERTY,
    changed: changed, arrival: arrival, read: read, showScript: showScript
  };
  flog('ready');
})();
// ==== end thornswood favourites ====
