// ==== thornswood own rooms ====
/*
  THE DOORS INTO THE ROOMS OF OUR OWN (#10494).

  Falkreath's temple is its Hall of the Dead too, and Skyrim put nothing under
  it. The Cleansing of Falkreath has a Hall of the Dead and Catacombs there,
  copied from Skyrim's by scripts/mods/own_rooms.py, and hatches that lead to
  them and into the inn: game/data/own-rooms.json says which.

  Each hatch is a load door in the plugin, so the game takes somebody through
  by itself. What the server adds is WHEN: a hatch belongs to a world event,
  and it opens while that event is on. The rest of the time it is shut to
  everybody, so the rooms are not a hideout with no way to be found.

  THE DOORS INSIDE THE ROOMS ALWAYS OPEN. An event can end, or be switched
  off, with people down there, and somebody can log back in there a week
  later. So nothing here shuts a door that leads out.

  NOBODY'S PROPERTY. The door table leaves these doors out
  (own_rooms.not_property), so none can be claimed or locked with a key.
*/
(function thornswoodOwnRooms() {
  var g = globalThis, LINE = 'It is barred from the other side.';
  var doc = null, ways = null, rooms = {};
  function rlog() { try { log.apply(null, ['own rooms:'].concat([].slice.call(arguments))); } catch (e) { /* no log here */ } }
  function lower(s) { return String(s || '').toLowerCase(); }

  // The table, or an Error that says what is wrong with it.
  function ownRoomsTable(d) {
    var desc = /^[0-9a-f]{1,6}:[^:]+\.es[mpl]$/i;
    if (!d || d.version !== 1 || !Array.isArray(d.rooms) || !Array.isArray(d.ways)) throw new Error('own-rooms.json needs version 1, rooms and ways');
    var leads = {};
    d.rooms.forEach(function (r) {
      if (!desc.test(r.cell) || !r.name || !r.doors) throw new Error('own-rooms.json has a room with no cell, name or doors');
      Object.keys(r.doors).forEach(function (o) { leads[r.doors[o].key] = r.doors[o].to; });
    });
    d.ways.forEach(function (w) {
      if (!desc.test(w.ref) || !w.event || w.when !== undefined && !/^[a-z0-9-]{1,32}$/.test(w.when) || w.also !== undefined && !(Array.isArray(w.also) && w.also.every(function (id) { return typeof id === 'string' && id; })) || leads[w.key] !== undefined) throw new Error('own-rooms.json: ' + w.key + ' has no ref or no event, or its when is no word, or its also is no list, or its key is another door\'s');
      leads[w.key] = w.to;
    });
    Object.keys(leads).forEach(function (k) { if (leads[leads[k]] !== k) throw new Error('own-rooms.json: ' + k + ' leads to ' + leads[k] + ', which does not lead back'); });
    return d;
  }

  try {
    doc = ownRoomsTable(typeof STAFF_DATA !== 'undefined' && STAFF_DATA['own-rooms.json']
      ? JSON.parse(JSON.stringify(STAFF_DATA['own-rooms.json']))
      : JSON.parse(fs.readFileSync(path.join(__dirname, 'data', 'own-rooms.json'), 'utf8').replace(/^\uFEFF/, '')));
    doc.rooms.forEach(function (r) { rooms[lower(r.cell)] = r; });
  } catch (e) { rlog('the table could not be read, so no hatch opens:', e && e.message); }

  /* From onActivate, for every press: the line a shut hatch answers with, or ''. */
  function refuse(refrId) {
    if (!doc) return '';
    if (!ways) {
      ways = {};
      doc.ways.forEach(function (w) {
        try { ways[mp.getIdFromDesc(w.ref)] = w; } catch (e) { rlog('no plugin has the hatch', w.key, w.ref); }
      });
    }
    var way = ways[refrId];
    if (!way) return '';
    var events = g.__thornswoodWorldEvents;
    // One with a when is hidden until the event's story has told that word (#9581).
    // also names the events that come after: the way is known by then.
    var open = events && events.isOn && (events.isOn(way.event) && (!way.when || events.told(way.event).indexOf(way.when) >= 0) || (way.also || []).some(events.isOn));
    return open ? '' : way.when ? way.shut || LINE : LINE;
  }
  function roomOf(cell) { return rooms[lower(cell)] || null; }

  // The rooms of the game with a hatch that works while this event is on.
  function hallsOf(event) {
    return doc ? doc.ways.filter(function (w) { return w.cell && (w.event === event || (w.also || []).indexOf(event) >= 0); }).map(function (w) { return w.cell; }) : [];
  }

  g.__thornswoodOwnRooms = { refuse: refuse, roomOf: roomOf, hallsOf: hallsOf, ownRoomsTable: ownRoomsTable };
  if (doc) rlog(doc.rooms.length + ' rooms and ' + doc.ways.length + ' hatches');
})();
// ==== end thornswood own rooms ====
