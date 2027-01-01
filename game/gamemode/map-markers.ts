// ==== thornswood map markers ====
/*
  FOUND MAP MARKERS ARE KEPT ON THE CHARACTER (#9059).

  WHAT THE CHARACTER FORGOT. Skyrim keeps which map markers have been found
  on the save, and every spawn here starts from a throwaway save, so the map
  forgot every town, camp and cave somebody had walked to at every login.
  That is the cause, and this block keeps them on the character, on the
  server, the way the alchemy block keeps known ingredient effects:

    found    every map marker this character has found, by desc, with when.

  WHERE ONE COMES FROM. Only the client's game sees a discovery: the front
  plugin hears the game's locationDiscovery event, which the engine makes
  name the marker reference found (fork, #9059), and sends /mapfound with
  that marker's desc. The server takes it only
  when that desc is a map marker in its own load order (a REFR carrying
  XMRK) and the character stands in the same world or cell within
  FOUND_REACH of it now. A line typed by hand or a modified client can add
  only a marker its character is at, never the whole map.

  AT ARRIVAL, SHOW_PROPERTY hands the owner's game every found desc under a
  new stamp, and its script puts each one back on the map with AddToMap,
  found and not only seen, as the discovery had left it. Fast travel stays
  off all the same: the client turns it off every frame.

  Learned enchantments, the second thing #9059 names, are already kept by
  the engine (#4579): CraftService::Disenchant keeps the effects on the
  character and the client marks them known again on arrival.
*/
(function () {
  'use strict';
  var g = (typeof globalThis !== 'undefined') ? globalThis : this;

  var MARKERS_PROPERTY = 'thornswoodMapMarkers';
  var SHOW_PROPERTY = 'thornswoodMapMarkersShow';
  /*
    How far from a map marker its finder may stand when the line comes in, in
    game units: two exterior cells. The game finds a marker from close by, and
    the line takes a moment to arrive, so this is wide; it is still a short
    walk, nowhere near the next town.
  */
  var FOUND_REACH = 8192;

  function mlog() {
    var a = Array.prototype.slice.call(arguments);
    a.unshift('[map markers]');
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

  // A destination diagram reads only actual server-record coordinates. A
  // verified exterior entrance is used for an indoor pin. Worlds measured
  // by the wake-table builder to share Tamriel's coordinates use its map;
  // other worlds keep their own frame. No arbitrary nearest capital.
  var mapEntrances;
  function mapLocation(cell,pos) {
    if(typeof DATA==='undefined'||typeof WORLDSPACES==='undefined'||typeof cell!=='string'||
      !Array.isArray(pos)||pos.length!==3||!pos.every(Number.isFinite))return null;
    var point=pos.slice(),entrance='';
    if(!WORLDSPACES.has(cell)) {
      if(!mapEntrances){
        mapEntrances={};
        if(typeof BUILDING_BY_DOOR!=='undefined'&&typeof WAY_OUT!=='undefined')Object.keys(BUILDING_BY_DOOR).forEach(function(ref){
          if(!WAY_OUT[ref]){var key=BUILDING_BY_DOOR[ref];(mapEntrances[key]||(mapEntrances[key]=[])).push(ref);}
        });
      }
      var choices=(mapEntrances[cell]||[]).map(function(ref){
        try{
          var id=idOfDesc(ref),at=mp.get(id,'locationalData');
          if(!id||descOf(id)!==ref||mp.get(id,'isDisabled')!==false||!at||!WORLDSPACES.has(at.cellOrWorldDesc)||
             !Array.isArray(at.pos)||at.pos.length!==3||!at.pos.every(Number.isFinite))return null;
          return {cell:at.cellOrWorldDesc,pos:at.pos};
        }catch(error){return null; /* an unloaded reference is not a verified entrance */}
      }).filter(Boolean);
      if(!choices.length)return {world:cell,pos:point,name:typeof BUILDING_NAME!=='undefined'&&BUILDING_NAME[cell]||cell,landmarks:[],interior:true};
      entrance=typeof BUILDING_NAME!=='undefined'&&BUILDING_NAME[cell]||'Exterior entrance';
      cell=choices[0].cell;point=choices[0].pos.slice();
    }
    var separate=typeof ownWorldOf==='function'?ownWorldOf(cell):null,world=separate?cell:'3c:Skyrim.esm';
    var marks=[];
    if(separate)separate.forEach(function(row){
      if(Array.isArray(row.door)&&row.door.length===2&&row.door.every(Number.isFinite))marks.push({name:String(typeof BUILDING_NAME!=='undefined'&&BUILDING_NAME[row.desc]||row.cell||row.kind||'Entrance'),pos:row.door.slice()});
    });
    else Object.keys(DATA.capitals||{}).forEach(function(key){var row=DATA.capitals[key];if(Array.isArray(row.pos)&&row.pos.length===2&&row.pos.every(Number.isFinite))marks.push({name:String(row.town||key),pos:row.pos.slice()});});
    var name=world==='3c:Skyrim.esm'?'Skyrim':world.toLowerCase()==='800:dragonborn.esm'?'Solstheim':world;
    return {world:world,pos:point,name:name,entrance:entrance,landmarks:marks.slice(0,80),interior:false};
  }
  g.__thornswoodMapLocation=mapLocation;


  // ------------------------------------------------------- the records --
  function fieldOf(rec, type) {
    var fields = (rec && rec.fields) || [];
    for (var i = 0; i < fields.length; i++) {
      if (fields[i] && String(fields[i].type) === type) { return fields[i].data || []; }
    }
    return null;
  }
  function float32(bytes, at) {
    var b = new Uint8Array(4);
    for (var i = 0; i < 4; i++) { b[i] = Number(bytes[at + i]) & 255; }
    return new DataView(b.buffer).getFloat32(0, true);
  }

  /*
    Where the map marker with this id stands and which world or cell owns it.
    A marker is a REFR with an XMRK field. Its DATA field opens with the
    position, three floats. The engine gives its global parent id separately.
  */
  var markerMemo = {};
  function markerAt(id) {
    id = Number(id) >>> 0;
    if (!id) { return null; }
    if (own(markerMemo, id)) { return markerMemo[id]; }
    var at = null;
    try {
      var found = mp.lookupEspmRecordById(id);
      var rec = found && found.record;
      if (rec && String(rec.type) === 'REFR' && fieldOf(rec, 'XMRK')) {
        var data = fieldOf(rec, 'DATA');
        if (data && data.length >= 12) {
          at = { pos: [float32(data, 0), float32(data, 4), float32(data, 8)],
                 parentId: rec.parentCellOrWorldId };
        }
      }
    } catch (e) { at = null; }
    markerMemo[id] = at;
    return at;
  }

  // -------------------------------------------------- the character's own --
  function read(actorId) {
    var rec = null;
    try { rec = mp.get(actorId, MARKERS_PROPERTY); } catch (e) { rec = null; }
    if (!rec || typeof rec !== 'object') { rec = {}; }
    return { found: (rec.found && typeof rec.found === 'object') ? rec.found : {} };
  }
  function write(actorId, rec) {
    try { mp.set(actorId, MARKERS_PROPERTY, rec); }
    catch (e) { mlog('could not write the record of', hex(actorId) + ':', e); }
  }

  /*
    What the owner's game is shown: every found desc that is a map marker in
    this load order, under a new stamp, so the script runs once for it. By
    desc, which the script finds in its own game, never the raw id (#6245).
  */
  function push(actorId, rec) {
    var show = [];
    for (var desc in rec.found) {
      if (own(rec.found, desc) && markerAt(idOfDesc(desc))) { show.push(desc); }
    }
    try { mp.set(actorId, SHOW_PROPERTY, { at: Date.now(), show: show }); }
    catch (e) { mlog('could not show', hex(actorId), 'the markers they found:', e); }
  }

  // ------------------------------------------------------------- the verbs --
  /*
    /mapfound <desc>, from the front plugin when the game found a marker.
    Answers what was decided, for the log and the tests: 'kept', 'known', or
    why it was refused. Nothing is said to the person either way: the game
    has already shown them the marker.
  */
  function found(actorId, rawDesc) {
    var id = Number(actorId) || 0;
    if (!id || !personOf(id)) { return 'nobody'; }
    var markerId = idOfDesc(rawDesc);
    var at = markerAt(markerId);
    if (!at) { return 'not a map marker'; }
    var desc = descOf(markerId);
    if (!desc) { return 'not a map marker'; }
    var location = null;
    try { location = mp.get(id, 'locationalData'); } catch (e) { location = null; }
    var pos = location && location.pos;
    var here = location && location.cellOrWorldDesc && idOfDesc(location.cellOrWorldDesc);
    if (!here || !Array.isArray(pos) || pos.length < 3) { return 'nowhere'; }
    if (!at.parentId || here !== at.parentId) { return 'wrong world or cell'; }
    var dx = Number(pos[0]) - at.pos[0], dy = Number(pos[1]) - at.pos[1], dz = Number(pos[2]) - at.pos[2];
    if (!(dx * dx + dy * dy + dz * dz <= FOUND_REACH * FOUND_REACH)) {
      mlog(hex(id), 'said they found', desc, 'from too far away; not kept');
      return 'too far';
    }
    var rec = read(id);
    if (own(rec.found, desc)) { return 'known'; }
    rec.found[desc] = Date.now();
    write(id, rec);
    return 'kept';
  }

  /*
    Somebody has come into the world (the character block's arrival): their
    game was started from a throwaway save, so it is shown every marker the
    character found, under a new stamp.
  */
  function arrival(actorId) {
    var id = Number(actorId) || 0;
    if (!id || !personOf(id)) { return; }
    push(id, read(id));
  }

  /*
    Edge triggered on v.at through ctx.state, because updateOwner runs every
    frame: the map is filled once for each stamp, and the stamp is kept only
    once the character was there. A marker the map already shows is left
    alone, and one the game cannot show is said in its console and skipped.
  */
  function showScript() {
    return [
      '(function(){',
      '  var v = ctx.value;',
      '  if (!v || !v.at || !Array.isArray(v.show)) { return; }',
      '  var st = ctx.state;',
      '  if (!st || st.thornswoodMapMarkersAt === v.at) { return; }',
      '  var sp = ctx.sp;',
      '  if (!sp.Game.getPlayer()) { return; }',
      '  st.thornswoodMapMarkersAt = v.at;',
      '  var formOf = ' + clientFormOfDesc() + ';',
      '  for (var i = 0; i < v.show.length; i++) {',
      '    try {',
      '      var ref = sp.ObjectReference.from(formOf(sp, v.show[i]));',
      '      if (ref && !ref.isMapMarkerVisible()) { ref.addToMap(true); }',
      '    } catch (e) { sp.printConsole("map markers: could not show " + v.show[i] + ": " + e); }',
      '  }',
      '})();'
    ].join('\n');
  }

  // ------------------------------------------------------------ register --
  try {
    // The server's own record: nobody's client reads it.
    mp.makeProperty(MARKERS_PROPERTY, {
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

  g.__thornswoodMapMarkers = {
    MARKERS_PROPERTY: MARKERS_PROPERTY, SHOW_PROPERTY: SHOW_PROPERTY, FOUND_REACH: FOUND_REACH,
    found: found, arrival: arrival, read: read, showScript: showScript
  };
  mlog('ready');
})();
// ==== end thornswood map markers ====
