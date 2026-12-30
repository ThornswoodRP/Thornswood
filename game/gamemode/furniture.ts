// ==== thornswood furniture ====
/*
  ============================================================================
  FURNITURE A HOLDER SETS DOWN, MOVES AND PICKS UP (#2679, split from #507).

  The design is on the issue (comment 6246616411). In short:

  A PIECE IS AN ITEM FIRST. A chair, a bench, a bed, a bedroll or a chest is
  a MISC record in Thornswood-Content.esp, made by the profession whose work
  it is (wood at the woodworking bench, cloth and rugs at the loom, metal and
  stone at the forge) and sold in an ordinary Trade like anything else.
  game/data/furniture.json is the catalog and every number: the cap for a
  building, the reach, how long a piece stays in your hands, the turn step
  and which kinds of base may be set down, and each piece's category and
  kind. A category names who makes its pieces, at which bench and rank, and
  what they take. Staff change the numbers there; nothing below is a number
  to argue with.

  A CRAFTING STATION IS A PIECE TOO (R92). Set down, it is the same furniture
  the world's own benches are, so the bench gate answers for it as for any
  other. It is made at the forge by a Master of the trade that works at it,
  with a Smith there (stationSmith, in the benches block).

  WHO ARRANGES. The building's holder, and whoever the holder put on the
  building's list. A key, a deed or a master key lets you in and does not
  let you move the furniture, and to anybody else the panel does not open at
  all (Patrick, R91: "don't even let them open the menu"). Staff may arrange
  a held building too: every change is a staff press, proved and written in
  the staff log. Only inside the held building itself (its interior cell),
  never outdoors and never in a building nobody holds.

  NOTHING IS TYPED. In the inventory, inside a building you may arrange and
  carrying a piece of furniture, a line names the lock key: Arrange
  furniture. It shuts the inventory and
  asks for the furniture panel (game/ui/thornswood-furniture.js), which
  lists the pieces you carry with a Place button each. Place sets the piece
  in front of you, facing you. With the crosshair on a piece you may
  arrange, the line names two keys: the mold key to Move it and the lock key
  to Pick it up. Move puts it in your hands for limits.carryMs: then the
  mold key sets it down in front of you and the lock key turns it by
  limits.turnStep. Pick up puts the item back in your pack and takes the
  piece out of the world. A chest with something in it is picked up from the
  panel, which asks first: what it holds goes into the pack in the same write
  as the chest does, and only for somebody the chest opens for (#9507).
  /furniture is the line the keys and the panel send, never typed, and is
  not in PLAYER_WORDS.

  WHERE IT IS KEPT. The fork keeps a reference the server placed with the
  world, the way it keeps the notice boards, the drop boxes and the
  woodworking benches (#2516, #516), and a placed chest keeps what is in it
  the way the drop box does. private/furniture.json, beside the property
  register, holds each piece: its reference, its row, its building, where it
  stands and its angle. It names nobody: a piece belongs to the building,
  not to whoever set it down. A piece that is not where the register says
  when the server starts is stood again, next to one of the building's own
  doors, the board's way (set the angle, then move).

  RELEASE. A claim that lapses, an eviction, a deed handed over: the pieces
  stay for the next holder, as property.md says of the chests already there.
  Deleting or resetting a character releases its claims (#2651, #2670,
  Release-List.ps1), and nothing here names a person, so there is nothing of
  the furniture's own to release. A wipe moves the world and the registers
  aside together, and private/furniture.json is in Wipe-Saves.ps1's list
  with property.json, so the register never outlives the references.

  A TOOL, NOT AN OUTCOME. The server checks and does what was asked and logs
  it under [property] furniture:. It decides nothing for anybody.

  A BEDROLL ON THE ROAD (#8129). Patrick, 6 Dec 2026, answer A on
  q-8129-outdoor-bedroll: a bedroll may be laid anywhere outdoors outside
  towns, with no campfire needed; it stays the owner's until they pick it
  up, only the owner or staff can pick it up, and it goes when its configured lifetime ends. So a row of the catalog with road: true (the bedroll) may also be
  laid out of doors, where nobody holds anything:

    WHERE. Outdoors is a worldspace, never a room. A town is the game's own
    answer, the TOWN_CELLS table scripts/dev/Build-TownCells.py reads out of
    the plugins (a square of ground whose location, or one it is inside, is
    a city or a town). Anywhere else out of doors takes a bedroll.
    The line in the inventory says Lay a bedroll down while one is carried
    there, and the panel lists only what may be laid out of doors.
    WHOSE. The piece keeps its owner's profile number, because only they
    move it or pick it up. Staff may pick up anybody's: that is a staff
    press, proved the way every staff press is (the staff block's
    unproven) and written in the staff log.
    LIFETIME. The elapsed lifetime is saved per piece and survives server
    restarts. Staff may change the lifetime of future placements.
    Resting on a road bedroll uses the road bedroll rate in the beds block.
*/
(function () {
  'use strict';
  var g = globalThis;

  var LINE_PROPERTY = 'thornswoodFurnitureLine';
  var PANEL_PROPERTY = 'thornswoodFurnitureView';

  function own(o, k) { return !!o && Object.prototype.hasOwnProperty.call(o, k); }
  function hex(id) { return (Number(id) >>> 0).toString(16); }
  function num(v, d) { var n = Number(v); return isFinite(n) ? n : d; }
  function wrap(a) { return ((num(a, 0) % 360) + 360) % 360; }

  /*
    The testable core. api is everything that reaches the world, so
    tests/test-2679-furniture.js drives this with a pretend one.
  */
  function create(api) {
    var doc = api.catalog || {};
    var limits = doc.limits || {};
    var rows = {};
    (doc.pieces || []).forEach(function (r) { if (r && r.key) { rows[r.key] = r; } });
    var roadRows = (doc.pieces || []).filter(function (r) { return roadRow(r); });
    var book = api.readRegister() || {};
    var pieces = (book && typeof book.pieces === 'object' && book.pieces) ? book.pieces : {};
    // Pieces taken out of a pack and not yet set down, waiting on the pack's save (#4901).
    var debits = (book && Array.isArray(book.debits)) ? book.debits : [];
    // In memory only: a piece in somebody's hands, by actor, { ref, until }.
    var carrying = {};
    var bedrollHours = Number(book.bedrollHours) > 0 ? Number(book.bedrollHours) : 8;
    var buildingCaps = book.buildingCaps && typeof book.buildingCaps === 'object' ? book.buildingCaps : {};
    var rooms = book.rooms && typeof book.rooms === 'object' ? book.rooms : {};
    var retired = book.retired && typeof book.retired === 'object' ? book.retired : {};
    var originals = book.originals && typeof book.originals === 'object' ? book.originals : {};

    // Claim generation follows the property record. A new owner never inherits edit grants or history.
    function roomOf(building) {
      var held = api.holderOf(building);
      if (!held) return null;
      var generation = String(held.by) + ':' + String(held.at || 0);
      var old = rooms[building];
      if (old && old.generation === generation) return old;
      return { generation: generation, grants: {}, layouts: {}, undo: [], redo: [] };
    }
    function saveRoom(building, room) {
      var prior = rooms;
      rooms = Object.assign({}, rooms);
      rooms[building] = room;
      if (!api.writePackRegister(payload(pieces, debits))) { rooms = prior; return false; }
      return true;
    }
    function ownerOf(actorId, building) {
      var held = api.holderOf(building);
      return !!held && held.by === api.profileOf(actorId);
    }
    function copy(value) { return JSON.parse(JSON.stringify(value)); }
    function distance(a, b) {
      return a && b ? Math.hypot(a[0]-b[0], a[1]-b[1], a[2]-b[2]) : Infinity;
    }
    function coordinates(actorId, values) {
      if (!Array.isArray(values) || values.length !== 4 || values.some(function (v) { return !Number.isFinite(v); })) return null;
      var pos = values.slice(0,3);
      if (distance(api.posOf(actorId), pos) > 4096) return null;
      return { pos: pos.map(function (v) { return Math.round(v * 10) / 10; }), angle: wrap(values[3]) };
    }
    function identity(p) { return p.designId || p.marker || ('legacy:' + hex(p.ref)); }
    function transformOf(p) { return { pos: p.pos.slice(), angle: p.angle }; }
    function sameTransform(p, t) { return distance(p.pos,t.pos) < .11 && Math.abs(((wrap(p.angle)-wrap(t.angle)+540)%360)-180) < .01; }
    function roomPiece(building, id) { return piecesIn(building).find(function (p) { return identity(p) === id; }); }
    function journal(room, operation, mode) {
      if (!room) return null;
      room = copy(room);
      if (mode === 'undo') { room.undo.pop(); room.redo.push(operation); }
      else if (mode === 'redo') { room.redo.pop(); room.undo.push(operation); }
      else { room.undo.push(operation); room.redo = []; }
      room.undo = room.undo.slice(-40); room.redo = room.redo.slice(-40);
      return room;
    }
    function payload(p, d) { return { pieces: p, debits: d, bedrollHours: bedrollHours, buildingCaps: buildingCaps, rooms: rooms, originals: originals, retired: retired }; }

    /* Whether this person may arrange only because they are staff: neither its holder nor on its list. */
    function staffOnly(actorId, building) {
      if (!building || !api.isStaff(actorId) || !api.holderOf(building) || ownerOf(actorId, building)) { return false; }
      var room = roomOf(building);
      return !(room && own(room.grants, String(api.profileOf(actorId))));
    }

    /* The rows this person carries a piece of, in the catalog's order: { row, n }. The pack is read once. */
    function carriedRows(actorId) {
      var pack = api.pack(actorId), out = [];
      (doc.pieces || []).forEach(function (row) {
        if (row && row.key && typeOn(row.type) && pack[row.itemDesc] > 0) { out.push({ row: row, n: pack[row.itemDesc] }); }
      });
      return out;
    }

    function typeOn(t) { return !!(limits.types && limits.types[t]); }
    /* A row that may be laid out of doors as well as set down in a building (#8129). */
    function roadRow(row) { return !!(row && row.road === true && typeOn(row.type)); }
    /* Where a piece stands: its building, or the worldspace it was laid in on the road. */
    function placeOf(p) { return (p && (p.road || p.building)) || ''; }
    function capOf(building) {
      var over = limits.buildings || {};
      return own(buildingCaps, building) ? num(buildingCaps[building], 0) : own(over, building) ? num(over[building], 0) : num(limits.perBuilding, 40);
    }
    function reach() { return num(limits.reach, 120); }
    function pickReach() { return num(limits.pickReach, 400); }
    function carryMs() { return num(limits.carryMs, 60000); }
    function turnStep() { return num(limits.turnStep, 45); }

    /* Answers whether the register was written. */
    function save() {
      return api.writeRegister(payload(pieces, debits)) !== false;
    }

    function piecesIn(building) {
      var out = [];
      for (var k in pieces) {
        if (own(pieces, k) && pieces[k] && pieces[k].building === building) { out.push(pieces[k]); }
      }
      return out;
    }

    /* Pieces for that building still waiting on a pack's save to be set down, which the cap counts too. */
    function waitingIn(building) {
      return debits.filter(function (d) { return d && d.kind === 'piece' && d.data && d.data.building === building; }).length;
    }
    function layoutBusy(building) {
      return debits.some(function(d){return d&&d.kind==='layout'&&d.data.building===building;});
    }

    /* The building the person stands in, when it is one the property block knows. */
    function buildingAt(actorId) {
      var cell = api.cellOf(actorId);
      return (cell && api.isBuilding(cell)) ? cell : '';
    }

    var OUTDOORS_ONLY = 'A bedroll is laid outdoors, outside the towns, and other furniture inside a building somebody holds.';
    var IN_TOWN = 'This is a town. Lay a bedroll down out of doors, away from the towns.';

    /* Out of doors and outside the towns: { road: the worldspace }, or { why }. See the block. */
    function roadAt(actorId) {
      var world = api.cellOf(actorId);
      if (!world || !api.isOutdoors(world)) { return { why: OUTDOORS_ONLY }; }
      if (api.inTown(world, api.posOf(actorId))) { return { why: IN_TOWN }; }
      return { road: world };
    }

    /* Whether this person owns a piece laid on the road. */
    function ownsRoad(actorId, p) {
      var pid = api.profileOf(actorId);
      return !!p && !!p.road && pid > 0 && p.owner === pid;
    }

    /* The first row that may be laid on the road and that they carry, or null. */
    function roadRowCarried(actorId) {
      if (!roadRows.length) { return null; }
      var pack = api.pack(actorId);
      for (var i = 0; i < roadRows.length; i++) {
        if (pack[roadRows[i].itemDesc] > 0) { return roadRows[i]; }
      }
      return null;
    }

    /* Pieces laid on the road in this worldspace that this person may touch: their own, or any for staff. */
    function roadPiecesFor(actorId, world) {
      var staff = !!api.isStaff(actorId);
      var out = [];
      for (var k in pieces) {
        if (!own(pieces, k)) { continue; }
        var p = pieces[k];
        if (p && p.ref && p.road && p.road === world && (staff || ownsRoad(actorId, p))) { out.push(hex(p.ref)); }
      }
      return out;
    }

    /* '' when they may arrange here, else the sentence that says why not. */
    function refusal(actorId, building) {
      if (!building) { return 'Furniture is arranged inside a building somebody holds.'; }
      var held = api.holderOf(building);
      if (!held) { return 'Nobody holds ' + api.nameOf(building) + '. Claim it first.'; }
      var room = roomOf(building);
      if (held.by !== api.profileOf(actorId) && !(room && own(room.grants, String(api.profileOf(actorId)))) &&
          !api.isStaff(actorId)) {
        return api.nameOf(building) + ' is held by ' + held.name +
          '. Its furniture is for them, and whoever they put on its list, to arrange.';
      }
      return '';
    }

    function carryOf(actorId) {
      var c = carrying[actorId];
      if (!c) { return null; }
      if (api.now() > c.until || !own(pieces, hex(c.ref))) { delete carrying[actorId]; return null; }
      return c;
    }

    function carrierOf(ref) {
      for (var a in carrying) {
        if (own(carrying, a) && carrying[a].ref === ref && api.now() <= carrying[a].until) { return Number(a); }
      }
      return 0;
    }

    /* Where a piece goes: reach in front of the person, on their own floor. */
    function inFront(actorId) {
      var p = api.posOf(actorId), a = api.angleOf(actorId);
      if (!p || !a) { return null; }
      var h = num(a[2], 0) * Math.PI / 180, r = reach();
      return [p[0] + Math.sin(h) * r, p[1] + Math.cos(h) * r, p[2]];
    }

    function near(actorId, ref) {
      var a = api.posOf(actorId), b = api.posOf(ref);
      if (!a || !b) { return false; }
      var dx = a[0] - b[0], dy = a[1] - b[1], dz = a[2] - b[2];
      return dx * dx + dy * dy + dz * dz <= pickReach() * pickReach();
    }

    /* What the client's lines need, written to the person: see LINE_PROPERTY. */
    function lineFor(actorId) {
      var building = buildingAt(actorId);
      if (!building) { return roadLineFor(actorId); }
      var may = !refusal(actorId, building);
      var c = may ? carryOf(actorId) : null;
      var n = api.nameOf(building);
      // Staff in somebody else's home are offered the panel, and no key on a piece they walk past.
      var asStaff = may && staffOnly(actorId, building);
      var said = '';
      if (asStaff) { said = 'Staff: arrange this building'; }
      else if (may && carriedRows(actorId).length) { said = 'Arrange furniture in ' + n; }
      var mine = may && !asStaff ? piecesIn(building).filter(function (x) { return !!x.ref; }) : [];
      return {
        b: building, n: n, may: may, a: said,
        p: mine.map(function (x) { return hex(x.ref); }),
        // A static has nothing under the crosshair, so where it stands goes with it (pieceLookedAt).
        s: mine.filter(function (x) { return (rows[x.key] || {}).type === 'STAT'; }).map(function (x) {
          return { r: hex(x.ref), p: x.pos, h: num(rows[x.key].mid, 0) };
        }),
        originals: Object.keys(originals[building]||{}).map(function(k){return originals[building][k];}),
        c: c ? hex(c.ref) : '', left: c ? Math.max(0, c.until - api.now()) : 0
      };
    }

    /*
      Out of a building: the bedrolls laid here they may touch, the one in
      their hands, and the inventory line while they carry one and may lay
      it down where they stand (a: the line's words, '' for no line).
    */
    function roadLineFor(actorId) {
      var world = api.cellOf(actorId);
      var mine = world ? roadPiecesFor(actorId, world) : [];
      var c = carryOf(actorId);
      if (c && pieces[hex(c.ref)].road !== world) { c = null; }
      var row = !roadAt(actorId).why ? roadRowCarried(actorId) : null;
      return {
        b: '', n: '', may: !!(mine.length || row || c),
        a: row ? 'Lay a ' + String(row.name).toLowerCase() + ' down' : '',
        p: mine, s: [], c: c ? hex(c.ref) : '', left: c ? Math.max(0, c.until - api.now()) : 0
      };
    }

    function look(actorId) { api.line(actorId, lineFor(actorId)); }

    /* Everybody in that building, or that worldspace for the road, has their lines written again after a change. */
    function lookAll(place) {
      (api.online() || []).forEach(function (id) {
        if (api.cellOf(id) === place) { look(id); }
      });
    }

    /* Somebody standing in that worldspace, to stand a road piece next to, or 0. */
    function someoneIn(world) {
      var on = api.online() || [];
      for (var i = 0; i < on.length; i++) { if (api.cellOf(on[i]) === world) { return on[i]; } }
      return 0;
    }

    /* Every bedroll laid on the road, for staff: whose, where and until when. */
    function roadBook() {
      var out = [];
      for (var k in pieces) {
        if (!own(pieces, k) || !pieces[k] || !pieces[k].road || !pieces[k].ref) { continue; }
        var p = pieces[k];
        out.push({ ref: hex(p.ref), name: (rows[p.key] || {}).name || p.key, who: p.ownerName || 'somebody',
                   where: api.whereIs(p.road, p.pos), expires: p.expires || 0 });
      }
      return out.sort(function (a, b) { return a.expires - b.expires; });
    }

    /* The panel: the pieces they carry, and what stands here. */
    function view(actorId, note) {
      var building = buildingAt(actorId);
      // Out of a building, only what may be laid on the road, and why not here (#8129).
      var road = building ? null : roadAt(actorId);
      var why = building ? refusal(actorId, building) : (road.why || '');
      var list = [];
      if (!why) {
        carriedRows(actorId).forEach(function (c) {
          list.push({ key: c.row.key, name: c.row.name, base: c.row.base, type: c.row.type, cat: c.row.category || '',
                      kind: c.row.kind || '', deco: !!c.row.decorationOnly, road: roadRow(c.row), carried: c.n });
        });
      }
      var staff = !!api.isStaff(actorId);
      var here = building ? piecesIn(building).length + waitingIn(building) : 0;
      var room = building && !why ? roomOf(building) : null;
      var owner = !!room && ownerOf(actorId, building);
      var nearby = owner ? (api.online() || []).filter(function (id) { return id !== actorId && api.cellOf(id) === building && api.profileOf(id)>0 && !own(room.grants,String(api.profileOf(id))); }).map(function(id){return {id:api.profileOf(id),name:api.nameSeenBy(actorId,id)};}) : [];
      // Who was let place here, by name only where the holder knows it (#7476): the register keeps the real one.
      var granted = {};
      if (owner) { Object.keys(room.grants).forEach(function (pid) { granted[pid] = api.knowsProfile(actorId, pid) ? room.grants[pid] : 'Stranger'; }); }
      var placed = building && !why ? piecesIn(building) : [];
      if (!building && !why) { placed = roadPiecesFor(actorId, road.road).map(function (id) { return pieces[id]; }); }
      return { open: true, n: building ? api.nameOf(building) : '', why: why, note: note || '',
               here: here, cap: building ? capOf(building) : 0, rows: list, staff: staff, asStaff: staffOnly(actorId, building),
               rolls: staff ? roadBook() : [],
               bedrollHours: bedrollHours, now: api.now(), building: building || '', road: !building,
               owner: owner, holder: building && api.holderOf(building) ? api.holderOf(building).name : '',
               generation: room ? room.generation : '', busy: debits.some(function(d){return d && d.data && (d.data.building === building || (d.data.piece && d.data.piece.building === building));}),
               grants: granted, nearby: nearby,
               removed: room ? Object.keys(originals[building]||{}).map(function(k){return originals[building][k];}).filter(function(p){return p.hidden;}) : [],
               layouts: owner ? Object.keys(room.layouts).map(function(k){return {id:k,name:room.layouts[k].name,at:room.layouts[k].at||0,count:room.layouts[k].pieces.length};}) : [],
               undo: room ? room.undo.length : 0, redo: room ? room.redo.length : 0,
               origin: api.posOf(actorId), facing: (api.angleOf(actorId)||[0,0,0])[2],
               placed: placed.filter(function (p) { return !!p.ref; }).map(function (p) {
                 var row = rows[p.key] || {};
                 var holds = row.type === 'CONT' ? api.containerCount(p.ref) : 0;
                 return { ref: hex(p.ref), id: identity(p), base: p.base, key: p.key, pos: p.pos, angle: p.angle, name: row.name || p.key,
                          cat: row.category || '', holds: holds, empty: holds === 0, mayEmpty: holds > 0 && !!building && api.opensStorage(actorId, building),
                          mine: ownsRoad(actorId, p), near: near(actorId, p.ref), move: !p.road || ownsRoad(actorId, p), expires: p.road ? p.expires || 0 : 0 };
               }) };
    }

    function stand(id, baseDesc, anchor, pos, angle) {
      api.turn(id, angle);
      api.moveNear(id, anchor, pos);
    }

    function place(actorId, key, target, history) {
      var building = buildingAt(actorId);
      if (!building) { return placeOnRoad(actorId, key); }
      var why = refusal(actorId, building);
      if (why) { return why; }
      if (layoutBusy(building)) return 'The room layout is being saved.';
      var row = own(rows, key) ? rows[key] : null;
      if (!row || !typeOn(row.type)) { return 'That is not furniture that can be set down.'; }
      if (!api.placementReady()) { return 'Furniture placement is unavailable just now.'; }
      if (!(api.count(actorId, row.itemDesc) > 0)) { return 'You carry no ' + row.name + '.'; }
      var cap = capOf(building);
      if (piecesIn(building).length + waitingIn(building) >= cap) {
        return api.nameOf(building) + ' already has ' + cap + ' pieces set down, which is all it takes.';
      }
      var bad = api.baseRefusal(row);
      if (bad) { api.log('furniture: refused', row.key + ':', bad); return 'That piece cannot be set down on this server.'; }
      var pos = target ? target.pos : inFront(actorId);
      if (!pos) { return 'Could not tell where you stand. Try again.'; }
      var angle = target ? target.angle : wrap(num(api.angleOf(actorId)[2], 0) + 180);
      // Set down only once the pack's take is saved (#4901): landPiece.
      var r = packs.begin(actorId, function (entries) { return api.cutOne(entries, row.itemDesc) || ('You carry no ' + row.name + '.'); },
                          'piece', { key: row.key, building: building, angle: angle, history: history || null, designId: history && history.operation ? history.operation.id : null,
                                     pos: pos.map(function (v) { return Math.round(v * 10) / 10; }), by: api.who(actorId) });
      if (r.why) { return r.why; }
      return r.line && r.line !== PIECE_DOWN ? r.line : '';
    }

    var PIECE_DOWN = 'It is set down.';
    var ROLL_DOWN = 'It is laid down and stays yours until you pick it up or its time runs out.';

    /*
      A bedroll laid out of doors, outside the towns (#8129): the same take
      out of the pack first (#4901), and the piece keeps its owner.
    */
    function placeOnRoad(actorId, key) {
      var row = own(rows, key) ? rows[key] : null;
      if (!row || !typeOn(row.type)) { return 'That is not furniture that can be set down.'; }
      if (!roadRow(row)) { return refusal(actorId, ''); }
      var r = roadAt(actorId);
      if (r.why) { return r.why; }
      var owner = api.profileOf(actorId);
      if (!(owner > 0)) { return 'The server cannot find your character right now. Give it a moment and try again.'; }
      if (!api.placementReady()) { return 'Furniture placement is unavailable just now.'; }
      if (!(api.count(actorId, row.itemDesc) > 0)) { return 'You carry no ' + row.name + '.'; }
      var bad = api.baseRefusal(row);
      if (bad) { api.log('furniture: refused', row.key + ':', bad); return 'That piece cannot be set down on this server.'; }
      var pos = inFront(actorId);
      if (!pos) { return 'Could not tell where you stand. Try again.'; }
      var angle = wrap(num(api.angleOf(actorId)[2], 0) + 180);
      var b = packs.begin(actorId, function (entries) { return api.cutOne(entries, row.itemDesc) || ('You carry no ' + row.name + '.'); },
                          'piece', { key: row.key, road: r.road, owner: owner, ownerName: api.nameOfPerson(actorId), angle: angle,
                                     pos: pos.map(function (v) { return Math.round(v * 10) / 10; }), by: api.who(actorId) });
      if (b.why) { return b.why; }
      return b.line || '';
    }

    /*
      A piece set down, once its item is saved out of the pack (#4901). Its
      place was fixed when it was asked for. One that cannot be stood just
      now stays in the register, the way standAll keeps one with nothing to
      stand next to, and is stood at the next start: the item is out of the
      pack for good, so the piece is never dropped.
    */
    function landPiece(d, landed) {
      var w = d.data;
      var row = own(rows, w.key) ? rows[w.key] : null;
      var name = row ? row.name : w.key;
      if (!landed) {
        return { line: 'Your pack was not saved with the ' + name + ' out of it, so it was not set down.' };
      }
      var piece = { ref: 0, marker: d.marker, designId: w.designId || d.marker, key: w.key, base: row ? row.base : w.base, pos: w.pos, angle: w.angle };
      if (w.road) { piece.road = w.road; piece.owner = w.owner; piece.ownerName = w.ownerName; piece.expires = api.now() + bedrollHours * 3600000; } else { piece.building = w.building; }
      return { name: name, piece: piece };
    }

    // A paid piece is durable before it gets a reference. Bind the disabled
    // reference before moving and enabling it in the building.
    var pendingPaid = {};
    function standPaidPiece(k, preferred) {
      var piece = pieces[k];
      pendingPaid[piece.marker] = k;
      if (!piece.base) { return false; }
      var where = placeOf(piece);
      var anchor = preferred && api.cellOf(preferred) === where ? preferred
        : (piece.road ? someoneIn(piece.road) : api.anchorIn(piece.building));
      if (!anchor) { return false; }
      try {
        var id = piece.ref;
        if (!(id && api.refStands(id, piece.base) && api.placementMarker(id) === piece.marker)) {
          id = api.stagePlacement(piece.base, piece.marker);
        }
        if (id !== piece.ref) {
          if (own(pieces, hex(id)) && pieces[hex(id)].marker !== piece.marker) {
            throw new Error('the placed reference already belongs to another registered piece');
          }
          var next = Object.assign({}, pieces);
          delete next[k];
          next[hex(id)] = Object.assign({}, piece, { ref: id });
          if (!api.writePackRegister(payload(next, debits))) { return false; }
          pieces = next;
          piece = next[hex(id)];
          pendingPaid[piece.marker] = hex(id);
        }
        if (!api.refAt(id, piece.base, where, piece.pos, piece.angle)) {
          stand(id, piece.base, anchor, piece.pos, piece.angle);
        }
        if (!api.refAt(id, piece.base, where, piece.pos, piece.angle)) {
          throw new Error('the disabled furniture did not reach its registered position');
        }
        api.enablePlacement(id);
        delete pendingPaid[piece.marker];
      } catch (e) {
        api.log('furniture: could not stand paid piece', piece.key + ':', e);
        return false;
      }
      lookAll(where);
      return true;
    }

    function commitPackDebit(land, row, paid, actor) {
      var result = land(row, paid);
      var next = Object.assign({}, pieces);
      var waiting = debits.filter(function (debit) { return debit !== row; });
      var priorRooms = rooms;
      var priorRetired = retired;
      if (row.kind === 'layout') return commitLayout(row, paid, actor);
      var building = row.data.building || (row.data.piece && row.data.piece.building);
      var h = row.data.history;
      if (paid && building && h) {
        var room = roomOf(building);
        if (room && room.generation === h.generation) {
          var operation = h.operation || { type: row.kind === 'piece' ? 'place' : 'pick',
            id: identity(result.piece), key: result.piece.key, target: transformOf(result.piece) };
          // A redo of a placement or undo of a pickup receives a fresh native marker.
          if (row.kind === 'piece') operation = Object.assign({}, operation, { id: identity(result.piece) });
          rooms = Object.assign({}, rooms); rooms[building] = journal(room, operation, h.mode);
        }
      }
      if (row.kind === 'pickup') {
        // Not saved into the pack: the piece is the register's again, where it still stands.
        if (!paid) { next[row.data.k] = result.piece; }
        else { retired = Object.assign({}, retired); retired[row.data.k] = result.piece; }
        if (!api.writePackRegister(payload(next, waiting))) { rooms = priorRooms; retired = priorRetired; return ''; }
        pieces = next;
        debits = waiting;
        if (paid) { finishRetire(row.data.k, result.name, row.data.by); }
        else if (result.piece.ref && api.refStands(result.piece.ref, result.piece.base)) { api.enablePlacement(result.piece.ref); }
        if (h && actor) showEditor(actor, result.line);
        lookAll(placeOf(result.piece));
        return result.line;
      }
      var k = 'w' + row.marker;
      if (paid) { next[k] = result.piece; }
      if (!api.writePackRegister(payload(next, waiting))) { rooms = priorRooms; return ''; }
      pieces = next;
      debits = waiting;
      if (!paid) { if (h && actor) showEditor(actor, result.line); return result.line; }
      if (standPaidPiece(k, actor)) {
        if (h && actor) showEditor(actor, PIECE_DOWN);
        if (row.data.road) {
          api.log('furniture:', row.data.by, 'laid a', result.name, 'down on the road at', row.data.pos.join(','), 'in', row.data.road);
          return ROLL_DOWN;
        }
        api.log('furniture:', row.data.by, 'set down a', result.name, 'in', api.nameOf(row.data.building));
        return PIECE_DOWN;
      }
      if (h && actor) showEditor(actor, 'Saved. The piece is waiting to stand.');
      return 'The ' + result.name + ' is kept in the register and will stand once it can be placed.';
    }

    var packs = api.packFirst(function () { return debits; }, function () {
      return api.writePackRegister(payload(pieces, debits));
    }, { piece: landPiece, pickup: landPickup, layout: function() {return {}; } }, commitPackDebit);

    /* The piece under their crosshair, when they may touch it: { piece } or { why }. */
    function reachable(actorId, refHex) {
      var p = own(pieces, String(refHex || '').toLowerCase()) ? pieces[String(refHex).toLowerCase()] : null;
      if (!p) { return { why: 'That is not a piece anybody set down.' }; }
      if (p.road) {
        if (api.cellOf(actorId) !== p.road) { return { why: 'That piece is somewhere else.' }; }
        if (!ownsRoad(actorId, p) && !api.isStaff(actorId)) {
          return { why: 'That bedroll is somebody else\'s. Only its owner, or staff, may pick it up.' };
        }
        if (!near(actorId, p.ref)) { return { why: 'Get closer to it.' }; }
        return { piece: p };
      }
      var building = buildingAt(actorId);
      if (building !== p.building) { return { why: 'That piece is in another building.' }; }
      var why = refusal(actorId, building);
      if (why) { return { why: why }; }
      if (layoutBusy(building)) return {why:'The room layout is being saved.'};
      if (!near(actorId, p.ref)) { return { why: 'Get closer to it.' }; }
      return { piece: p };
    }

    function move(actorId, refHex) {
      var r = reachable(actorId, refHex);
      if (r.why) { return r.why; }
      if (r.piece.road && !ownsRoad(actorId, r.piece)) { return 'Only its owner moves a bedroll. Staff may pick it up.'; }
      var other = carrierOf(r.piece.ref);
      if (other && other !== actorId) { return 'Somebody else has that piece in their hands.'; }
      carrying[actorId] = { ref: r.piece.ref, until: api.now() + carryMs() };
      api.log('furniture:', api.who(actorId), 'took up', r.piece.key, hex(r.piece.ref), 'to move it');
      look(actorId);
      return '';
    }

    function down(actorId) {
      var c = carryOf(actorId);
      if (!c) { look(actorId); return 'You are not carrying a piece.'; }
      var p = pieces[hex(c.ref)];
      if (p.road) {
        var r = roadAt(actorId);
        if (r.why || r.road !== p.road) {
          delete carrying[actorId];
          look(actorId);
          return 'The bedroll stays where it was. ' + (r.why || 'It is laid in the same land it was taken up in.');
        }
      } else {
        var building = buildingAt(actorId);
        if (building !== p.building || refusal(actorId, building) || layoutBusy(building)) {
          delete carrying[actorId];
          look(actorId);
          return 'The piece stays in ' + api.nameOf(p.building) + '.';
        }
      }
      var pos = inFront(actorId);
      if (!pos) { return 'Could not tell where you stand. Try again.'; }
      try { stand(p.ref, p.base, actorId, pos, p.angle); } catch (e) {
        api.log('furniture: could not move', hex(p.ref) + ':', e);
        return 'It would not go there.';
      }
      p.pos = pos.map(function (v) { return Math.round(v * 10) / 10; });
      delete carrying[actorId];
      save();
      api.log('furniture:', api.who(actorId), 'set', p.key, hex(p.ref), 'down at', p.pos.join(','), 'in', placeOf(p));
      lookAll(placeOf(p));
      return '';
    }

    function turn(actorId) {
      var c = carryOf(actorId);
      if (!c) { look(actorId); return 'You are not carrying a piece.'; }
      var p = pieces[hex(c.ref)];
      if (p.building && layoutBusy(p.building)) return 'The room layout is being saved.';
      var angle = wrap(p.angle + turnStep());
      try { stand(p.ref, p.base, p.ref, p.pos, angle); } catch (e) {
        api.log('furniture: could not turn', hex(p.ref) + ':', e);
        return 'It would not turn.';
      }
      p.angle = angle;
      c.until = api.now() + carryMs();
      save();
      look(actorId);
      return '';
    }

    /*
      PICKED UP, REGISTER FIRST (#7016). The item used to go into the pack with
      a plain inventory write, and the piece came off the register after. The
      engine saves the pack with the character, later, and the register is
      written now, so a register write that failed, or a server that stopped
      between the two, left the item in the saved pack and the piece still in
      the register, to be picked up again. And a piece that would not come up
      had its item taken back out of the pack.

      Now the piece leaves the register in the same write as the debit that
      puts its item in the pack, through packFirst (#4901): the register no
      longer holds it before the pack is written, so it cannot be picked up
      twice whenever the register is written. Once the engine says the pack
      was saved with the item (landPickup, landed), the piece comes out of
      the world. A pack that was not saved with it lands nothing, the piece
      is the register's again, where it still stands, and nothing was handed
      over to take back.
    */
    function pick(actorId, refHex, cmd, editor, history, withContents, anywhere) {
      var r = anywhere ? roadPiece(refHex) : editor ? editorPiece(actorId, refHex) : reachable(actorId, refHex);
      if (r.why) { return r.why; }
      var p = r.piece;
      // Somebody else's bedroll on the road: a staff press, proved and logged (#8129).
      var staffPick = !!p.road && !ownsRoad(actorId, p);
      if (staffPick) {
        var proof = api.staffMay(actorId, cmd);
        if (proof) { return proof; }
      }
      var row = own(rows, p.key) ? rows[p.key] : null;
      if (!row) { return 'That piece is not in the catalog any more. Staff can take it up.'; }
      var other = carrierOf(p.ref);
      if (other && other !== actorId) { return 'Somebody else has that piece in their hands.'; }
      var contents = [];
      if (row.type === 'CONT' && !api.containerEmpty(p.ref)) {
        if (!withContents) { return 'Empty the ' + row.name + ' first.'; }
        if (!api.opensStorage(actorId, p.building)) { return 'Only the holder, and whoever has the key, empties the ' + row.name + '.'; }
        contents = api.contentsOf(p.ref);
        if (!contents) { return 'What the ' + row.name + ' holds could not be read, so it stays where it is.'; }
      }
      var k = hex(p.ref);
      var held = pieces;
      pieces = Object.assign({}, held);
      delete pieces[k];
      var b = packs.begin(actorId, function (entries) {
                            var put = api.putOne(entries, row.itemDesc);
                            if (put && contents.length) { put = api.putAll(put.entries, contents); }
                            return put || ('Your pack would not take the ' + row.name + ', so it stays where it is.');
                          },
                          'pickup', { k: k, piece: p, by: api.who(actorId), history: history || null });
      if (b.why) { pieces = held; return b.why; }
      hideTaken();
      if (carrying[actorId] && carrying[actorId].ref === p.ref) { delete carrying[actorId]; }
      if (staffPick) { api.staffRecord(actorId, p, row.name); }
      lookAll(placeOf(p));
      return b.line || '';
    }

    /*
      WHILE THE PACK IS BEING SAVED the piece is out of the world: its item,
      and what a chest held, are on their way into a pack, so nobody sits on
      it, opens it or puts anything in it meanwhile, and whoever already has
      a chest open moves nothing in or out of it (leaving, which mp.onPutItem
      and mp.onTakeItem ask). It comes back as it was
      if the pack was not saved (commitPackDebit), and at a start the ones
      still waiting are put out of the world again before anybody is in.
    */
    function hideTaken() {
      debits.forEach(function (d) {
        var p = d && d.kind === 'pickup' && d.data ? d.data.piece : null;
        if (!p || !p.ref || !api.refStands(p.ref, p.base)) { return; }
        try { api.hidePiece(p.ref); } catch (e) { api.log('furniture: could not put away', hex(p.ref) + ':', e); }
      });
    }

    /* Whether a piece is on its way into a pack, so nothing goes in or out of it. */
    function leaving(ref) {
      var k = hex(ref);
      return own(retired, k) || debits.some(function (d) { return !!d && d.kind === 'pickup' && !!d.data && d.data.k === k; });
    }

    /* A bedroll on the road wherever it lies, for the list staff pick up from. */
    function roadPiece(refHex) {
      var k = String(refHex || '').toLowerCase();
      var p = own(pieces, k) ? pieces[k] : null;
      return p && p.road && p.ref ? { piece: p } : { why: 'That bedroll is not there any more.' };
    }

    /* A piece picked up, once the pack is saved with its item, or not (#7016). */
    function landPickup(d, landed) {
      var p = d.data.piece;
      var row = own(rows, p.key) ? rows[p.key] : null;
      var name = row ? row.name : p.key;
      if (!landed) {
        return { piece: p, name: name, line: 'Your pack was not saved with the ' + name + ' in it, so it stays where it is.' };
      }
      return { piece: p, name: name, line: '' };
    }

    /* Out of the world, once nothing holds it but the pack it went into. */
    function finishRetire(key, name, by) {
      var p=retired[key];
      if(!p)return;
      // Never delete a reference that has been reused for a different piece.
      if(p.ref && api.refStands(p.ref,p.base) && (!p.marker || api.placementMarker(p.ref)===p.marker)) {
        try { api.remove(p.ref); } catch(e) {api.log('furniture: retirement pending',key,e);return;}
      }
      var prior=retired;retired=Object.assign({},retired);delete retired[key];
      if(!api.writePackRegister(payload(pieces,debits)))retired=prior;
      api.log('furniture:',by,'picked up the',name,hex(p.ref),'in',placeOf(p));
    }



    /*
      At start: every piece stood where the register says. One the server
      still has is moved back if it wandered; one it does not is placed
      again, next to a door of its own building. One with nothing to stand
      next to is said, and stays in the register for the next start.

      Road bedrolls retain their recorded expiry through reload and restart.
    */
    function expireRoad() {
      var changed = false;
      for (var k in pieces) {
        if (!own(pieces, k)) { continue; }
        var p = pieces[k];
        if (!p || !p.road) { continue; }
        if (!p.expires) { p.expires = api.now() + bedrollHours * 3600000; changed = true; }
        if (api.now() < p.expires || carrierOf(p.ref)) { continue; }
        try { if (p.ref) api.remove(p.ref); }
        catch (e) { api.log('furniture: could not expire bedroll', k, e); continue; }
        delete pieces[k]; changed = true;
        lookAll(p.road);
      }
      if (changed) save();
    }

    function standAll(restart) {
      var changed = false, stood = 0, kept = 0, gone = 0;
      hideTaken();
      for (var k in pieces) {
        if (!own(pieces, k)) { continue; }
        var p = pieces[k];
        if (p && p.road) {
          if (!p.expires) { p.expires = api.now() + bedrollHours * 3600000; changed = true; }
          if (api.now() >= p.expires) {
            try { if (p.ref) api.remove(p.ref); } catch (e) { api.log('furniture: could not expire bedroll', k, e); continue; }
            delete pieces[k]; changed = true; gone++;
          } else if (p.marker && (!p.ref || !api.placementEnabled(p.ref))) {
            standPaidPiece(k, 0);
          }
          continue;
        }
        if (!p || !p.base || !p.building || !p.pos) { continue; }
        if (p.marker) {
          if (p.ref && api.refAt(p.ref, p.base, p.building, p.pos, p.angle) &&
              api.placementMarker(p.ref) === p.marker && api.placementEnabled(p.ref)) {
            kept++;
          } else {
            var localRef = p.ref && api.cellOf(p.ref) === p.building ? p.ref : 0;
            if (!localRef && !api.anchorIn(p.building)) {
              api.log('furniture: nothing to stand', p.key, k, 'next to in', p.building);
            }
            if (standPaidPiece(k, localRef)) { stood++; }
          }
          continue;
        }
        if (api.refAt(p.ref, p.base, p.building, p.pos, p.angle)) { kept++; continue; }
        var id = api.refStands(p.ref, p.base) ? p.ref : 0;
        var anchor = (id && api.cellOf(id) === p.building) ? id : api.anchorIn(p.building);
        if (!anchor) {
          api.log('furniture: nothing to stand', p.key, k, 'next to in', p.building);
          continue;
        }
        try {
          if (!id) { id = api.place(p.base); }
          stand(id, p.base, anchor, p.pos, p.angle);
        } catch (e) {
          api.log('furniture: could not stand', p.key, k + ':', e);
          continue;
        }
        if (id !== p.ref) { delete pieces[k]; p.ref = id; pieces[hex(id)] = p; }
        changed = true;
        stood++;
      }
      if (changed) { save(); }
      api.log('furniture:', kept, 'piece(s) where they were,', stood, 'stood again,', gone, 'laid on the road taken up at the start');
      return { kept: kept, stood: stood, gone: gone };
    }

    /*
      /furniture and the words after it, from the inventory key, the panel's
      buttons and the crosshair keys. Answers a sentence for the person, or ''.
    */
    function editorPiece(actorId, id) {
      var building = buildingAt(actorId), why = refusal(actorId, building);
      if (why) return {why:why};
      var p = roomPiece(building, id);
      if (!p || !p.ref || distance(api.posOf(actorId), p.pos) > 4096 || carrierOf(p.ref)) return {why:'Choose an available piece in this room.'};
      return {piece:p};
    }
    // Persist the intended transform before touching the reference. Restart and
    // settlement recover that destination if movement, confirmation or streaming fails.
    function changeTransforms(actorId, building, targets, room) {
      var next = Object.assign({}, pieces), priorRooms = rooms;
      for (var i=0; i<targets.length; i++) {
        var action = targets[i], p = roomPiece(building,action.id);
        if (!p || !p.ref || carrierOf(p.ref) || !sameTransform(p,action.from) || distance(api.posOf(actorId),p.pos)>4096 || distance(api.posOf(actorId),action.to.pos)>4096)
          return 'The room has changed or a piece is out of reach. Refresh first.';
        next[hex(p.ref)] = Object.assign({},p,action.to);
      }
      rooms = Object.assign({},rooms); rooms[building] = room;
      if (!api.writePackRegister(payload(next,debits))) { rooms=priorRooms; return 'The room could not be saved.'; }
      pieces=next;
      targets.forEach(function(action){
        var p=roomPiece(building,action.id);
        try { stand(p.ref,p.base,actorId,p.pos,p.angle); } catch(e){ api.log('furniture: transform pending',action.id,e); }
        pendingTransforms[hex(p.ref)] = true;
      });
      lookAll(building);
      return '';
    }
    var pendingTransforms={};
    var editors={};

    function showEditor(actor,note) { if(editors[actor] && buildingAt(actor)===editors[actor]) api.show(actor,view(actor,note)); }
    function original(actorId, building, desc) {
      if(!api.originalInfo) return null;
      var p=api.originalInfo(building,desc);
      if(!p || distance(api.posOf(actorId),p.pos)>4096) return null;
      return p;
    }
    function originalChange(actorId,building,room,op,mode) {
      var hidden=mode==='undo'?!op.hidden:op.hidden;
      var p=original(actorId,building,op.desc);
      if(!p) return 'That built-in decoration is not available in this room.';
      op=Object.assign({},op,{desc:p.desc});
      var existing=(originals[building]||{})[op.desc];
      if((existing&&existing.hidden===hidden)||(!existing&&!hidden)) return 'The decoration already has that state.';
      var next=Object.assign({},originals), prior=originals, priorRooms=rooms;
      next[building]=Object.assign({},originals[building]||{});
      if(Object.keys(next[building]).length>=200&&!own(next[building],op.desc))return 'This room has reached its original decoration limit.';
      next[building][op.desc]=Object.assign({},p,{hidden:hidden});
      originals=next;rooms=Object.assign({},rooms);rooms[building]=journal(room,op,mode);
      if(!api.writePackRegister(payload(pieces,debits))) {originals=prior;rooms=priorRooms;return 'The room could not be saved.';}
      lookAll(building);
      return '';
    }
    function snapshot(building) {
      return piecesIn(building).filter(function(p){return !!p.ref;}).map(function(p){return {id:identity(p),key:p.key,target:transformOf(p)};});
    }

    // A saved layout reconciles the pack and room in one receipt. Filled
    // chests and out-of-reach pieces stay at their existing identities.
    function layoutPlan(actorId, building, desired) {
      var unused=piecesIn(building).filter(function(p){return !!p.ref;}), keep=[], add=[], remove=[], skipped=0;
      var pool={};
      desired.forEach(function(want){
        var row=rows[want.key];
        if(!row || !typeOn(row.type)){skipped++;return;}
        var index=unused.findIndex(function(p){return identity(p)===want.id&&p.key===want.key;});
        if(index<0)index=unused.findIndex(function(p){return p.key===want.key&&distance(api.posOf(actorId),p.pos)<=4096&&!carrierOf(p.ref);});
        if(index<0){if(distance(api.posOf(actorId),want.target.pos)<=4096)add.push(want);else skipped++;return;}
        var p=unused.splice(index,1)[0];
        var safe=distance(api.posOf(actorId),p.pos)<=4096&&distance(api.posOf(actorId),want.target.pos)<=4096&&!carrierOf(p.ref);
        keep.push({id:identity(p),key:p.key,target:safe?want.target:transformOf(p),ref:p.ref});
        if(!safe&&!sameTransform(p,want.target))skipped++;
      });
      unused.forEach(function(p){
        var row=rows[p.key];
        if(!row||distance(api.posOf(actorId),p.pos)>4096||carrierOf(p.ref)||(row.type==='CONT'&&!api.containerEmpty(p.ref))){
          keep.push({id:identity(p),key:p.key,target:transformOf(p),ref:p.ref});return;
        }
        remove.push(p);
      });
      remove.forEach(function(p){pool[p.key]=(pool[p.key]||0)+1;});
      var additions=[];
      add.forEach(function(want){
        var row=rows[want.key];
        if(!own(pool,want.key))pool[want.key]=0;
        if(keep.length+additions.length>=capOf(building)||!api.placementReady()||api.baseRefusal(row)||pool[want.key]+api.count(actorId,row.itemDesc)<=0){skipped++;return;}
        pool[want.key]--;
        additions.push({id:want.id,key:want.key,target:want.target,marker:require('crypto').randomUUID()});
      });
      return {keep:keep,add:additions,remove:remove,skipped:skipped};
    }

    function commitLayout(row, paid, actor) {
      var plan=row.data.plan, building=row.data.building, waiting=debits.filter(function(d){return d!==row;});
      var next=Object.assign({},pieces), priorRooms=rooms, priorRetired=retired;
      if(paid){
        retired=Object.assign({},retired);
        plan.remove.forEach(function(p){var key=hex(p.ref);delete next[key];retired[key]=p;});
        plan.keep.forEach(function(p){var key=hex(p.ref);if(next[key])next[key]=Object.assign({},next[key],p.target);});
        plan.add.forEach(function(p){var catalog=rows[p.key];next['w'+p.marker]={ref:0,marker:p.marker,designId:p.id,key:p.key,base:catalog.base,building:building,pos:p.target.pos,angle:p.target.angle};});
        var room=roomOf(building);
        if(room&&room.generation===row.data.generation){
          var op=row.data.operation||{type:'layout',before:row.data.before,after:plan.keep.concat(plan.add).map(function(p){return {id:p.id,key:p.key,target:p.target};})};
          rooms=Object.assign({},rooms);rooms[building]=journal(room,op,row.data.mode);
        }
      }
      if(!api.writePackRegister(payload(next,waiting))){rooms=priorRooms;retired=priorRetired;return '';}
      pieces=next;debits=waiting;
      if(!paid){showEditor(actor,'Your pack was not saved. The layout was not changed.');return '';}
      plan.remove.forEach(function(p){finishRetire(hex(p.ref),p.key,row.data.by);});
      plan.keep.forEach(function(p){pendingTransforms[hex(p.ref)]=true;});
      plan.add.forEach(function(p){standPaidPiece('w'+p.marker,actor);});
      lookAll(building);
      showEditor(actor,plan.skipped?'Layout saved; '+plan.skipped+' pieces could not be matched or placed.':'Layout saved.');
      return '';
    }

    function loadLayout(actorId,building,room,desired,mode,operation) {
      var plan=layoutPlan(actorId,building,desired);
      if(!plan.remove.length&&!plan.add.length){
        var changes=plan.keep.map(function(p){var old=pieces[hex(p.ref)];return {id:p.id,from:transformOf(old),to:p.target};}).filter(function(t){return !sameTransform(t.from,t.to);});
        if(!changes.length)return plan.skipped?'Some pieces are missing or out of reach.':'The room already matches this layout.';
        var op=operation||{type:'move',targets:changes};
        return changeTransforms(actorId,building,changes,journal(room,op,mode));
      }
      var result=packs.begin(actorId,function(entries){
        var taken=[];
        for(var i=0;i<plan.remove.length;i++){
          var credit=api.putOne(entries,rows[plan.remove[i].key].itemDesc);
          if(!credit)return 'The pack could not take a removed piece.';
          entries=credit.entries;
        }
        for(var j=0;j<plan.add.length;j++){
          var debit=api.cutOne(entries,rows[plan.add[j].key].itemDesc);
          if(!debit)return 'The pack no longer has the required furniture.';
          entries=debit.entries;taken=taken.concat(debit.taken);
        }
        return {entries:entries,taken:taken};
      },'layout',{building:building,generation:room.generation,plan:plan,before:snapshot(building),mode:mode,operation:operation,by:api.who(actorId)});
      return result.why||result.line||'';
    }

    function edit(actorId, words, cmd) {
      var action=String(words[1]||''), building=buildingAt(actorId), why=refusal(actorId,building);
      if (why) return why;
      var room=roomOf(building), was=room.generation;
      if (String(words[2])!==was) return 'The claim changed. Refresh the room.';
      if (debits.some(function(d){return d && d.data && (d.data.building===building || (d.data.piece&&d.data.piece.building===building));})) return 'Wait for the pack to be saved.';
      var id=String(words[3]||''), target=coordinates(actorId,words.slice(4,8).map(Number));
      var op, p, mode, list, history={generation:was};
      if (action==='place') return target ? place(actorId,id,target,history) : 'Choose a valid position in this room.';
      if (action==='pick') return pick(actorId,id,cmd,true,history,words[4]==='empty');
      if (action==='removeoriginal'||action==='restoreoriginal') {
        return originalChange(actorId,building,room,{type:'original',desc:id,hidden:action==='removeoriginal'});
      }
      if (action==='move') {
        var r=editorPiece(actorId,id); if(r.why) return r.why; p=r.piece;
        if (!target) return 'Choose a valid position in this room.';
        op={type:'move',targets:[{id:id,from:transformOf(p),to:target}]};
        return changeTransforms(actorId,building,op.targets,journal(room,op));
      }
      if (action==='undo'||action==='redo') {
        mode=action; list=room[mode]; op=list[list.length-1];
        if(!op) return 'Nothing to '+mode+'.';
        history.mode=mode; history.operation=op;
        if(op.type==='original') return originalChange(actorId,building,room,op,mode);
        if(op.type==='layout') return loadLayout(actorId,building,room,mode==='undo'?op.before:op.after,mode,op);
        if(op.type==='move') {
          var changes=op.targets.map(function(t){return action==='undo'?{id:t.id,from:t.to,to:t.from}:t;});
          return changeTransforms(actorId,building,changes,journal(room,op,mode));
        }
        if((op.type==='place'&&mode==='undo')||(op.type==='pick'&&mode==='redo')) return pick(actorId,op.id,cmd,true,history);
        if(roomPiece(building,op.id)) return 'That piece already exists.';
        if(distance(api.posOf(actorId),op.target.pos)>4096) return 'Get closer to that position.';
        return place(actorId,op.key,op.target,history);
      }
      if (!ownerOf(actorId,building)) return 'Only the holder manages grants and saved layouts.';
      room=copy(room);
      if(action==='grant'||action==='revoke') {
        var pid=Number(id);
        if(!Number.isSafeInteger(pid)||pid<1||pid===api.profileOf(actorId)) return 'Choose another character.';
        if(action==='grant') {
          var person=(api.online()||[]).find(function(a){return api.profileOf(a)===pid&&api.cellOf(a)===building;});
          if(!person||distance(api.posOf(actorId),api.posOf(person))>4096) return 'Choose a character in this room.';
          if(Object.keys(room.grants).length>=40&&!own(room.grants,id)) return 'The permission list is full.';
          room.grants[id]=api.nameOfPerson(person);
        } else delete room.grants[id];
      } else if(action==='save') {
        var name=words.slice(3).join(' ').trim();
        if(name.length<2||name.length>64||!/[a-zA-Z0-9]/.test(name)) return 'Enter a layout name of 2 to 64 characters.';
        if(Object.keys(room.layouts).length>=12) return 'Remove a stored layout first.';
        var key=String(api.now())+'-'+Object.keys(room.layouts).length;
        while(own(room.layouts,key))key+='-1';
        room.layouts[key]={name:name,at:api.now(),pieces:piecesIn(building).filter(function(p){return !!p.ref;}).map(function(p){return {id:identity(p),key:p.key,target:transformOf(p)};})};
      } else if(action==='forget') {
        if(!own(room.layouts,id)) return 'That layout is gone.';
        delete room.layouts[id];
      } else if(action==='load') {
        var layout=room.layouts[id]; if(!layout) return 'That layout is gone.';
        return loadLayout(actorId,building,room,layout.pieces);
      } else return 'Unknown room action.';
      if(!saveRoom(building,room)) return 'The room could not be saved.';
      lookAll(building);
      return '';
    }

    /* Why somebody gets no panel, '' when they do: to anybody the holder has not put on the list there is none (R91). */
    function shutTo(actorId) {
      var here = buildingAt(actorId);
      return here ? refusal(actorId, here) : api.isStaff(actorId) ? '' : roadAt(actorId).why || '';
    }

    function command(actorId, words, cmd) {
      var verb = String((words && words[0]) || 'open').toLowerCase();
      var said = '';
      if (verb === 'look') { look(actorId); return ''; }
      var here = buildingAt(actorId);
      if (verb === 'open') {
        look(actorId);
        var shut = shutTo(actorId);
        if (shut) { return shut; }
        editors[actorId] = here;
        api.show(actorId, view(actorId));
        return '';
      }
      // A change staff make in a home that is not theirs is a staff press: proved, and in the staff log.
      if (STAFF_PRESSES.indexOf(verb) >= 0 && staffOnly(actorId, here)) {
        var proof = api.staffMay(actorId, cmd);
        if (proof) { return proof; }
        var what = verb === 'edit' ? [words[1]].concat(words.slice(3)) : words;
        said = change(actorId, verb, words, cmd);
        if (!said) { api.arrangeRecord(actorId, here, api.holderOf(here), what.join(' ')); }
        return said;
      }
      return change(actorId, verb, words, cmd);
    }

    var STAFF_PRESSES = ['edit', 'place', 'move', 'down', 'turn', 'pick'];

    function change(actorId, verb, words, cmd) {
      var said = '';
      if (verb === 'editclose') { delete editors[actorId]; return ''; }
      if (verb === 'edit') { if (editors[actorId]!==buildingAt(actorId)) return 'Open this room first.'; said = edit(actorId, words, cmd); showEditor(actorId, said); return said; }
      if (verb === 'place') {
        said = place(actorId, String(words[1] || ''));
        if (shutTo(actorId)) { return said; }
        // The page shuts itself on Place so the piece can be seen; it opens
        // again only to say why a piece was not set down.
        var after = view(actorId, said);
        after.open = !!said;
        api.show(actorId, after);
        return said;
      }
      if (verb === 'hours' || verb === 'cap') {
        var refused = api.staffMay(actorId, cmd);
        if (refused) { return refused; }
        var n = Number(words[1]);
        if (!Number.isSafeInteger(n) || n < 1 || n > (verb === 'hours' ? 720 : 300)) { return 'Choose a whole number in range.'; }
        var prevHours = bedrollHours, prevCaps = buildingCaps;
        var building=buildingAt(actorId);
        if (verb === 'hours') { bedrollHours = n; }
        else {
          if(words[2])building=String(words[2]);
          if (!building || !api.isBuilding(building)) { return 'Choose a building or stand in it first.'; }
          buildingCaps = Object.assign({}, buildingCaps); buildingCaps[building] = n;
        }
        if (!api.writePackRegister(payload(pieces,debits))) { bedrollHours = prevHours; buildingCaps = prevCaps; return 'The setting could not be saved.'; }
        api.log('furniture:', api.who(actorId), 'set', verb, n);
        if (api.settingRecord) api.settingRecord(actorId, verb, n, building);
        api.show(actorId, view(actorId, 'Setting saved.'));
        return '';
      }
      if (verb === 'move') { return move(actorId, words[1]); }
      if (verb === 'down') { return down(actorId); }
      if (verb === 'turn') { return turn(actorId); }
      if (verb === 'pick') { return pick(actorId, words[1], cmd); }
      if (verb === 'roll') {
        if (!api.isStaff(actorId)) { return 'That bedroll is somebody else\'s. Only its owner, or staff, may pick it up.'; }
        said = pick(actorId, words[1], cmd, false, null, false, true);
        api.show(actorId, view(actorId, said));
        return said;
      }
      return '';
    }

    /*
      A RENAMED CHARACTER'S NAME ON THE ROOM LISTS (#10894). A room's list of
      who may arrange it keeps the name each person had when they were let
      in, and a bedroll laid on the road keeps its owner's, so a staff
      rename left the old name on both. renamed(pid, name) puts the new name
      on every list they are on and on every road bedroll they own, and
      answers { counts, saved }; a refused write puts the rooms back as they
      were and answers saved false.
    */
    function renamed(pid, name) {
      var key = String(Number(pid) || 0), n = String(name || '');
      var counts = { grants: 0, bedrolls: 0 };
      if (key === '0' || !n) { return { counts: counts, saved: true }; }
      var nextRooms = copy(rooms), nextPieces = copy(pieces);
      Object.keys(nextRooms).forEach(function (b) {
        var room = nextRooms[b];
        if (room && room.grants && own(room.grants, key) && room.grants[key] !== n) { room.grants[key] = n; counts.grants++; }
      });
      Object.keys(nextPieces).forEach(function (k) {
        var p = nextPieces[k];
        if (p && p.road && String(Number(p.owner) || 0) === key && p.ownerName !== n) { p.ownerName = n; counts.bedrolls++; }
      });
      if (!counts.grants && !counts.bedrolls) { return { counts: counts, saved: true }; }
      var wasRooms = rooms;
      rooms = nextRooms;
      if (!api.writePackRegister(payload(nextPieces, debits))) { rooms = wasRooms; return { counts: counts, saved: false }; }
      pieces = nextPieces;
      return { counts: counts, saved: true };
    }

    /*
      WHAT A DELETED CHARACTER LEFT HERE IS LET GO (#10906), through
      __thornswoodRelease, the 'furniture' part, the way every register that
      names a character lets go (the release of deleted characters block).
      Their place on another holder's list of who may arrange a room goes,
      with the name it kept; a room whose holder they were (the property
      part frees the claim) goes with its list and its saved layouts; and a
      bedroll they laid on the road stands until its time ends, with no name
      on it and nobody's but staff to pick up. who.profile(pid) says whether
      a profile is let go. Counts, and whether the register took the write.
    */
    function release(who) {
      var gone = function (pid) { pid = Number(pid) || 0; return pid > 0 && who.profile(pid); };
      var counts = { grants: 0, rooms: 0, bedrolls: 0 };
      var nextRooms = {}, nextPieces = {};
      Object.keys(rooms).forEach(function (b) {
        var room = rooms[b];
        if (!room || gone(String(room.generation || '').split(':')[0])) { counts.rooms++; return; }
        var grants = {};
        Object.keys(room.grants || {}).forEach(function (pid) {
          if (gone(pid)) { counts.grants++; } else { grants[pid] = room.grants[pid]; }
        });
        nextRooms[b] = Object.assign({}, room, { grants: grants });
      });
      Object.keys(pieces).forEach(function (k) {
        var p = pieces[k];
        if (p && p.road && gone(p.owner)) {
          counts.bedrolls++;
          nextPieces[k] = Object.assign({}, p, { owner: 0, ownerName: 'somebody' });
        } else { nextPieces[k] = p; }
      });
      if (!counts.grants && !counts.rooms && !counts.bedrolls) { return { counts: counts, saved: true }; }
      var priorRooms = rooms;
      rooms = nextRooms;
      if (!api.writePackRegister(payload(nextPieces, debits))) { rooms = priorRooms; return { counts: counts, saved: false }; }
      pieces = nextPieces;
      return { counts: counts, saved: true };
    }

    return {
      release: release,
      command: command, look: look, lineFor: lineFor, view: view, place: place, move: move,
      renamed: renamed,
      down: down, turn: turn, pick: pick, leaving: leaving, standAll: standAll, refusal: refusal, capOf: capOf, roadAt: roadAt,
      buildingView: function(building){return api.isBuilding(building)?{here:piecesIn(building).length+waitingIn(building),cap:capOf(building),bedrollHours:bedrollHours}:null;},
      settle: function () {
        packs.settle();
        expireRoad();
        Object.keys(retired).forEach(function(key){finishRetire(key,retired[key].key,'recovery');});
        var online=api.online()||[];
        Object.keys(editors).forEach(function(k){
          var actor=Number(k), building=editors[k];
          if(online.indexOf(actor)<0||buildingAt(actor)!==building||refusal(actor,building)) {
            if(online.indexOf(actor)>=0)api.show(actor,{open:false});
            delete editors[k];
          }
        });
        for (var ref in pendingTransforms) {
          var p=pieces[ref];
          if(!p || api.refAt(p.ref,p.base,p.building,p.pos,p.angle)) {delete pendingTransforms[ref];continue;}
          var anchor=api.cellOf(p.ref)===p.building?p.ref:api.anchorIn(p.building);
          if(anchor) try {stand(p.ref,p.base,anchor,p.pos,p.angle);} catch(e) {api.log('furniture: retrying transform',ref,e);}
        }
        for (var marker in pendingPaid) {
          var key = pendingPaid[marker];
          if (own(pieces, key)) { standPaidPiece(key, 0); }
          else { delete pendingPaid[marker]; }
        }
      },
      pieces: function () { return pieces; }, carrying: function () { return carrying; }
    };
  }

  g.__thornswoodFurnitureCreate = create;
  if (typeof mp === 'undefined' || !mp) { return; }

  var fs = require('fs');
  var path = require('path');

  function catalog() {
    var root = typeof __dirname === 'string' ? __dirname : path.dirname(__filename);
    // #2873: on a server the file is not beside this one; STAFF_DATA carries it.
    // A copy, because the pieces are written to below.
    var doc = typeof STAFF_DATA !== 'undefined' && STAFF_DATA['furniture.json']
      ? JSON.parse(JSON.stringify(STAFF_DATA['furniture.json']))
      : JSON.parse(fs.readFileSync(path.join(root, 'data', 'furniture.json'), 'utf8').replace(/^\uFEFF/, ''));
    (doc.pieces || []).forEach(function (r) {
      r.itemDesc = String(r.item) + ':Thornswood-Content.esp';
      r.kind = r.kind || ((doc.categories || {})[r.category] || {}).kind || '';
    });
    return doc;
  }

  function registerPath() {
    var dir = 'private';
    try {
      var s = JSON.parse(fs.readFileSync('server-settings.json', 'utf8'));
      if (s && typeof s.privDir === 'string' && s.privDir) { dir = s.privDir; }
    } catch (e) { }
    return path.join(dir, 'furniture.json');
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

  // The furniture register as it was read at this start (#4529).
  var furnitureRead = storeRead(registerPath(), 'furniture piece');

  /*
    The ground outdoors that is a town's (#8129), out of the plugins by
    scripts/dev/Build-TownCells.py: for each worldspace with a town in it,
    town (its ground is a town's where a square says nothing of its own) and
    except (the squares, "x,y" of the exterior cell grid, that say otherwise).
  */
  var TOWN_CELLS = table('TOWN_CELLS');
  var TOWN_SQUARE = 4096;
  var townExcept = {};
  Object.keys(TOWN_CELLS).forEach(function (w) {
    var set = {};
    (TOWN_CELLS[w].except || []).forEach(function (sq) { set[sq] = true; });
    townExcept[w] = set;
  });
  function inTown(world, pos) {
    if (!own(TOWN_CELLS, world)) { return false; }
    if (!pos) { return true; }
    var sq = Math.floor(Number(pos[0]) / TOWN_SQUARE) + ',' + Math.floor(Number(pos[1]) / TOWN_SQUARE);
    return !!TOWN_CELLS[world].town !== !!townExcept[world][sq];
  }

  /* The hold a spot outdoors is in, by the name on the map, for the list of bedrolls staff read. */
  function whereIs(world, pos) {
    return HOLD_WORDS[groundOf(world, pos).hold] || 'The wilds';
  }

  /* A worldspace, and so out of doors, by its own record. Asked once per place. */
  var outdoorsKnown = {};
  function isOutdoors(desc) {
    desc = String(desc || '');
    if (!desc) { return false; }
    if (own(outdoorsKnown, desc)) { return outdoorsKnown[desc]; }
    var out = false;
    try {
      var res = mp.lookupEspmRecordById(idOf(desc) >>> 0);
      out = !!(res && res.record && String(res.record.type) === 'WRLD');
    } catch (e) { out = false; }
    outdoorsKnown[desc] = out;
    return out;
  }

  function plog() {
    var a = ['[property]'];
    for (var i = 0; i < arguments.length; i++) { a.push(arguments[i]); }
    log.apply(null, a);
  }

  function refSelf(id) { return { type: 'form', desc: mp.getDescFromId(id) }; }
  function refCall(fn, id, args) {
    return mp.callPapyrusFunction('method', 'ObjectReference', fn, refSelf(id), args || []);
  }
  function baseOf(id) { try { return String(mp.get(id, 'baseDesc') || '').toLowerCase(); } catch (e) { return ''; } }
  function cellOf(id) { try { return String(mp.get(id, 'worldOrCellDesc') || ''); } catch (e) { return ''; } }

  /* The first plain stack of that item in the pack, its index, or -1. */
  function entriesOf(id) {
    try { var inv = mp.get(id, 'inventory'); return ((inv && inv.entries) || []).slice(); } catch (e) { return null; }
  }
  function plain(e) {
    for (var k in e) { if (own(e, k) && k !== 'baseId' && k !== 'count' && e[k] !== undefined && e[k] !== null) { return false; } }
    return true;
  }

  var doc = null;
  try { doc = catalog(); } catch (e) { plog('furniture: game/data/furniture.json would not read, so nobody can arrange:', e); return; }

  try {
    mp.makeProperty(LINE_PROPERTY, {
      isVisibleByOwner: true, isVisibleByNeighbors: false,
      updateOwner: [
        '(function(){',
        '  try {',
        '    var v = ctx.value;',
        '    if (!v || typeof v !== "object") { return; }',
        '    var was = globalThis.thornswoodFurnitureLine;',
        '    if (was && was.stamp === v.at) { return; }',
        '    globalThis.thornswoodFurnitureLine = { stamp: v.at, seen: Date.now(), may: !!v.may,',
        '      b: String(v.b || ""), n: String(v.n || ""), a: String(v.a || ""), c: String(v.c || ""),',
        '      left: Number(v.left) || 0, p: Array.isArray(v.p) ? v.p.map(String) : [], s: Array.isArray(v.s) ? v.s : [], originals: Array.isArray(v.originals) ? v.originals : [] };',
        '  } catch (e) { }',
        '})();'
      ].join('\n'),
      updateNeighbor: ''
    });
  } catch (e) { /* made by an earlier load. harmless. */ }
  try {
    mp.makeProperty(PANEL_PROPERTY, {
      isVisibleByOwner: true, isVisibleByNeighbors: false,
      updateOwner: [
        '(function(){',
        '  try {',
        '    var v = ctx.value;',
        '    if (!v || typeof v !== "object") { return; }',
        '    var st = ctx.state;',
        '    if (!st || st.thornswoodFurnitureAt === v.at) { return; }',
        '    st.thornswoodFurnitureAt = v.at;',
        '    globalThis.thornswoodFurnitureView = v;',
        '    var src = "(function(){try{var d=" + JSON.stringify(v) + ";window.thornswoodFurnitureView=d;" +',
        '      "if(window.thornswoodFurniture&&window.thornswoodFurniture.setData){window.thornswoodFurniture.setData(d);}" +',
        '      "}catch(e){}})();";',
        '    try { ctx.sp.browser.executeJavaScript(src); } catch (e) { }',
        '  } catch (e) { }',
        '})();'
      ].join('\n'),
      updateNeighbor: ''
    });
  } catch (e) { /* made by an earlier load. harmless. */ }

  var stamp = 0;
  function stamped(v) {
    var out = JSON.parse(JSON.stringify(v));
    stamp = Math.max(Date.now(), stamp + 1);
    out.at = stamp;
    return out;
  }

  function prop() { return g.__thornswoodProperty || null; }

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

  /* One furniture item out of a list of pack entries, for packFirst: { entries, taken }, or null when none is there. */
  function cutOne(entries, itemDesc) {
    var baseId = idOf(itemDesc) >>> 0;
    if (!baseId) { return null; }
    for (var i = 0; i < entries.length; i++) {
      var e = entries[i];
      if (!e || (e.baseId >>> 0) !== baseId || !(Number(e.count) > 0)) { continue; }
      e.count = Number(e.count) - 1;
      if (e.count <= 0) { entries.splice(i, 1); }
      return { entries: entries, taken: [{ baseId: baseId, count: 1 }] };
    }
    return null;
  }

  /* One furniture item into a list of pack entries, for a piece picked up through packFirst (#7016): { entries, taken }, or null. Never gold. */
  function putOne(entries, itemDesc) {
    var baseId = idOf(itemDesc) >>> 0;
    if (!baseId || baseId === 0xF) { return null; }
    for (var i = 0; i < entries.length; i++) {
      if (entries[i] && (entries[i].baseId >>> 0) === baseId && plain(entries[i])) {
        entries[i] = { baseId: baseId, count: (Number(entries[i].count) || 0) + 1 };
        return { entries: entries, taken: [] };
      }
    }
    entries.push({ baseId: baseId, count: 1 });
    return { entries: entries, taken: [] };
  }

  /* A line to a person in the world, from a piece that landed or let go after they asked. */
  function tellPerson(pid, line, err) {
    if (err) { plog('furniture: a take out of a pack:', err); return; }
    if (!line) { return; }
    var online = [];
    try { online = mp.get(0, 'onlinePlayers') || []; } catch (e) { online = []; }
    for (var i = 0; i < online.length; i++) {
      var pidHere = 0;
      try { pidHere = Number(mp.get(online[i], 'profileId')) || 0; } catch (e2) { pidHere = 0; }
      if (pidHere !== Number(pid)) { continue; }
      if (typeof notify === 'function') {
        try { notify(online[i], line); } catch (e3) { plog('furniture: could not log a line to', hex(online[i]) + ':', e3); }
      }
      if (typeof say === 'function') {
        try { say(online[i], line); } catch (e4) { plog('furniture: could not say a line to', hex(online[i]) + ':', e4); }
      }
      return;
    }
  }

  var placementField = 'thornswoodFurniturePlacement';
  var placementRegistered = false;
  try {
    mp.makeProperty(placementField, {
      isVisibleByOwner: false, isVisibleByNeighbors: false, updateOwner: '', updateNeighbor: ''
    });
    placementRegistered = true;
  } catch (err) { plog('could not register furniture placement markers:', err); }

  /* The catalog by the running server's form ids, worked out once. */
  var itemsKnown = null, staticsKnown = null;
  function itemByBase() {
    if (!itemsKnown) {
      itemsKnown = {};
      doc.pieces.forEach(function (r) { var id = idOf(r.itemDesc) >>> 0; if (id) { itemsKnown[id] = r.itemDesc; } });
    }
    return itemsKnown;
  }
  function staticByBase() {
    if (!staticsKnown) {
      staticsKnown = {};
      doc.pieces.forEach(function (r) { var id = r.type === 'STAT' ? idOf(r.base) >>> 0 : 0; if (id && !staticsKnown[id]) { staticsKnown[id] = r; } });
    }
    return staticsKnown;
  }

  /*
    What a chest held, into a list of pack entries, for a chest picked up with
    its contents: each stack with everything the engine keeps beside it (a
    name, a temper, an enchantment), added to a stack that is the same in all
    of it, or beside the others. { entries, taken }, or null past what one
    stack can count.
  */
  function putAll(entries, contents) {
    function sort(e) {
      var out = {};
      Object.keys(e).sort().forEach(function (k) {
        if (k === 'count' || ((k === 'worn' || k === 'wornLeft') && !e[k])) { return; }
        out[k] = e[k];
      });
      return JSON.stringify(out);
    }
    for (var i = 0; i < contents.length; i++) {
      var add = JSON.parse(JSON.stringify(contents[i])), key = sort(add), at = -1;
      for (var j = 0; j < entries.length && at < 0; j++) { if (sort(entries[j]) === key) { at = j; } }
      if (at < 0) { entries.push(add); continue; }
      var n = Number(entries[at].count) + Number(add.count);
      if (!Number.isSafeInteger(n) || n > 0x7fffffff) { return null; }
      entries[at].count = n;
    }
    return { entries: entries, taken: [] };
  }

  g.__thornswoodFurniture = create({
    catalog: doc,
    now: function () { return Date.now(); },
    log: plog,
    readRegister: function () { return furnitureRead.doc; },
    writeRegister: function (book) {
      try { storeWrite(registerPath(), JSON.stringify(book, null, 1), furnitureRead); return true; }
      catch (e) { plog('furniture: could not write', registerPath() + ':', e); return false; }
    },
    writePackRegister: function (book) {
      try {
        if (furnitureRead.bad) { throw new Error('the furniture register could not be read at startup'); }
        var file = registerPath();
        fs.mkdirSync(path.dirname(file), { recursive: true });
        mp.writeFileWhole(file, JSON.stringify(book, null, 1));
        return true;
      } catch (e) { plog('furniture: could not commit a placement:', e); return false; }
    },
    packFirst: function (book, keep, landers, commit) {
      return packFirst(mp, book, keep, landers, tellPerson, 'thornswoodFurnitureDebit', commit, require('crypto').randomUUID, admitPackDebit);
    },
    placementReady: function () {
      return placementRegistered && typeof mp.writeFileWhole === 'function' &&
        typeof mp.placeDisabledFurniture === 'function';
    },
    placementMarker: function (id) { return mp.get(id, placementField); },
    placementEnabled: function (id) { return mp.get(id, 'isDisabled') === false; },
    stagePlacement: function (baseDesc, marker) {
      return mp.placeDisabledFurniture(idOf(baseDesc) >>> 0, marker);
    },
    enablePlacement: function (id) { mp.set(id, 'isDisabled', false); },
    cutOne: cutOne,
    putOne: putOne,
    putAll: putAll,
    /* What a chest holds, its stacks as the engine keeps them, or null when it could not be read. */
    contentsOf: function (id) {
      var entries = entriesOf(id);
      return entries ? entries.filter(function (e) { return e && Number(e.count) > 0; }) : null;
    },
    containerCount: function (id) {
      var entries = entriesOf(id);
      return entries ? entries.reduce(function (n, e) { return n + (e ? Number(e.count) || 0 : 0); }, 0) : 1;
    },
    hidePiece: function (id) { mp.set(id, 'isDisabled', true); },
    whereIs: whereIs,
    actorOf: function (desc) { try { return mp.getIdFromDesc(desc) >>> 0; } catch (e) { return 0; } },
    cellOf: cellOf,
    posOf: function (id) { try { return mp.get(id, 'pos') || null; } catch (e) { return null; } },
    angleOf: function (id) { try { return mp.get(id, 'angle') || null; } catch (e) { return null; } },
    isBuilding: function (cell) {
      var P = prop();
      return !!(P && P.doorsOf && P.doorsOf(cell).length);
    },
    holderOf: function (b) { var P = prop(); return P ? P.holderOf(b) : null; },
    nameOf: function (b) { var P = prop(); return P ? P.nameOf(b) : b; },
    // Who a chest in a held building opens for (#9507): the holder, a key, the deed or its master key.
    opensStorage: function (actorId, building) {
      var P = prop(), held = P ? P.holderOf(building) : null;
      if (!held) { return false; }
      var pid = 0;
      try { pid = Number(mp.get(actorId, 'profileId')) || 0; } catch (e) { pid = 0; }
      return (pid > 0 && held.by === pid) || P.holdsKey(actorId, building) || P.holdsDeed(actorId, building) ||
        P.holdsMasterKey(actorId, building);
    },
    nameOfPerson: function (actorId) {
      try { return String((mp.get(actorId, 'appearance') || {}).name || '') || 'somebody'; } catch (e) { return 'somebody'; }
    },
    // What one person reads another as: their name once they are friends, Stranger until then (#7476).
    nameSeenBy: function (viewerId, actorId) {
      var soc = g.__thornswoodSocial;
      return soc && soc.nameSeenBy ? soc.nameSeenBy(viewerId, actorId) : 'Stranger';
    },
    // The same by profile, for a guest who may be offline: a friend not in a disguise, as social.ts knows it.
    knowsProfile: function (viewerId, pid) {
      var soc = g.__thornswoodSocial;
      return !!(soc && soc.knowsProfile && soc.knowsProfile(viewerId, Number(pid)));
    },
    profileOf: function (actorId) {
      try { return Number(mp.get(actorId, 'profileId')) || 0; } catch (e) { return 0; }
    },
    isOutdoors: isOutdoors,
    inTown: inTown,
    // The test every staff command uses: the chat block's isStaff (#2551).
    isStaff: function (actorId) {
      var f = g.__thornswoodIsStaff;
      var pid = 0;
      try { pid = Number(mp.get(actorId, 'profileId')) || 0; } catch (e) { pid = 0; }
      try { return g.__thornswoodStaffPermissions?g.__thornswoodStaffPermissions.allows(pid,'claims','staff'):pid > 0 && typeof f === 'function' && !!f(pid); } catch (e2) { return false; }
    },
    /* '' when this press is a staff press the staff block takes, else why not (#8129). */
    staffMay: function (actorId, cmd) {
      var pid = 0;
      try { pid = Number(mp.get(actorId, 'profileId')) || 0; } catch (e) { pid = 0; }
      var f = g.__thornswoodIsStaff;
      var staff = false;
      try { staff = g.__thornswoodStaffPermissions?g.__thornswoodStaffPermissions.allows(pid,'claims','staff'):pid > 0 && typeof f === 'function' && !!f(pid); } catch (e2) { staff = false; }
      if (!staff) { return 'That bedroll is somebody else\'s. Only its owner, or staff, may pick it up.'; }
      var st = g.__thornswoodStaff;
      if (!st || typeof st.unproven !== 'function' || typeof st.record !== 'function') {
        return 'The staff log is not loaded on this server, so no staff press is taken. Say so in the dev channel.';
      }
      return st.unproven(cmd, pid) || '';
    },
    /* The staff press in the staff log: who picked up whose bedroll, and where. */
    settingRecord: function (actorId, verb, amount, building) {
      var pid = Number(mp.get(actorId, 'profileId')) || 0;
      var name = String((mp.get(actorId, 'appearance') || {}).name || 'somebody');
      g.__thornswoodStaff.record('furniture', pid, name, 0, '', 'set ' + verb + ' to ' + amount, 0, { building: building });
    },
    /* What staff changed in a home that is not theirs. */
    arrangeRecord: function (actorId, building, held, what) {
      var pid = 0, n = '';
      try { pid = Number(mp.get(actorId, 'profileId')) || 0; } catch (e) { pid = 0; }
      try { n = String((mp.get(actorId, 'appearance') || {}).name || ''); } catch (e2) { n = ''; }
      var P = prop();
      try {
        g.__thornswoodStaff.record('furniture', pid, n || 'somebody', held ? Number(held.by) || 0 : 0,
          held ? String(held.name || '') : '', 'in ' + (P ? P.nameOf(building) : building) + ': ' + what, 0,
          { building: building, as: 'staff' });
      } catch (e3) { plog('furniture: could not write the staff log for', building + ':', e3); }
    },
    staffRecord: function (actorId, piece, name) {
      var pid = 0, n = '';
      try { pid = Number(mp.get(actorId, 'profileId')) || 0; } catch (e) { pid = 0; }
      try { n = String((mp.get(actorId, 'appearance') || {}).name || ''); } catch (e2) { n = ''; }
      try {
        g.__thornswoodStaff.record('roadbedroll', pid, n || 'somebody',
          Number(piece.owner) || 0, String(piece.ownerName || 'somebody'),
          'the ' + name + ' at ' + (piece.pos || []).join(', ') + ' in ' + piece.road, 0,
          { world: piece.road, pos: piece.pos, as: 'staff' });
      } catch (e3) { plog('furniture: could not write the staff log for', hex(piece.ref) + ':', e3); }
    },
    who: function (actorId) {
      var n = '';
      try { n = String((mp.get(actorId, 'appearance') || {}).name || ''); } catch (e) { n = ''; }
      return (n || 'somebody') + ' (' + hex(actorId) + ')';
    },
    online: function () { try { return mp.get(0, 'onlinePlayers') || []; } catch (e) { return []; } },
    /* What the pack holds of the catalog, by item: { itemDesc: count }. */
    pack: function (actorId) {
      var out = {};
      (entriesOf(actorId) || []).forEach(function (e) {
        var desc = e ? itemByBase()[e.baseId >>> 0] : '';
        if (desc) { out[desc] = (out[desc] || 0) + (Number(e.count) || 0); }
      });
      return out;
    },
    count: function (actorId, itemDesc) {
      var baseId = idOf(itemDesc) >>> 0;
      if (!baseId) { return 0; }
      var n = 0;
      (entriesOf(actorId) || []).forEach(function (e) { if (e && (e.baseId >>> 0) === baseId) { n += Number(e.count) || 0; } });
      return n;
    },
    // Only unlinked, unowned Skyrim furniture/decorations with a known original
    // interior cell may be hidden. No arbitrary form IDs or quest objects.
    originalInfo: function(building,desc) {
      if(typeof desc!=='string'||!/^([0-9a-f]{1,6}):Skyrim\.esm$/i.test(desc))return null;
      try {
        var id=idOf(desc)>>>0, found=mp.lookupEspmRecordById(id), rec=found.record;
        if(!rec||rec.type!=='REFR'||rec.parentCellOrWorldId!==(idOf(building)>>>0)||(rec.flags&0x820))return null;
        var fields=rec.fields||[];
        if(fields.some(function(f){return ['VMAD','XTEL','XESP','XLKR','XOWN','XLCN','XLRL','XACT','XEMI','XMBR','XIS2','XTRI'].indexOf(f.type)>=0;}))return null;
        var nameField=fields.find(function(f){return f.type==='NAME';}), posField=fields.find(function(f){return f.type==='DATA';});
        if(!nameField||nameField.data.length<4||!posField||posField.data.length<24)return null;
        var baseId=found.toGlobalRecordId(Buffer.from(nameField.data).readUInt32LE(0));
        var base=(mp.lookupEspmRecordById(baseId)||{}).record;
        if(!base||base.type!=='STAT'||(base.flags&0x20)||(base.fields||[]).some(function(f){return f.type==='VMAD';}))return null;
        var row=staticByBase()[baseId];
        if(!row)return null;
        var raw=Buffer.from(posField.data), pos=[raw.readFloatLE(0),raw.readFloatLE(4),raw.readFloatLE(8)];
        if(pos.some(function(n){return !Number.isFinite(n);}))return null;
        return {desc:mp.getDescFromId(id),name:row.name,pos:pos,base:row.base};
      }catch(e){return null;}
    },
    /*
      The base is there and of the kind its row says, and a container base
      neither respawns nor brings contents of its own, so setting one down
      makes nothing out of nothing. '' when it is fine.
    */
    baseRefusal: function (row) {
      var id = idOf(row.base) >>> 0;
      var rec = null;
      try { rec = id ? (mp.lookupEspmRecordById(id) || {}).record : null; } catch (e) { rec = null; }
      if (!rec) { return row.base + ' is not in the load order'; }
      if (String(rec.type) !== row.type) { return row.base + ' is a ' + rec.type + ', not a ' + row.type; }
      if (row.type === 'CONT') {
        var fields = rec.fields || [];
        for (var i = 0; i < fields.length; i++) {
          var t = fields[i] && String(fields[i].type);
          if (t === 'CNTO') { return row.base + ' carries contents of its own'; }
          if (t === 'DATA' && fields[i].data && (fields[i].data[0] & 0x02)) { return row.base + ' respawns'; }
        }
      }
      return '';
    },
    place: function (baseDesc) {
      var id = idOf(baseDesc) >>> 0;
      if (!id) { throw new Error(baseDesc + ' is not in the load order'); }
      return mp.place(id);
    },
    // Angle before the move: the move is what streams it, with its angle (see the boards).
    turn: function (id, angle) { refCall('SetAngle', id, [0, 0, angle]); },
    moveNear: function (id, anchor, pos) {
      var at = mp.get(anchor, 'pos');
      refCall('MoveTo', id, [refSelf(anchor), pos[0] - at[0], pos[1] - at[1], pos[2] - at[2], false]);
    },
    remove: function (id) {
      try { refCall('Delete', id, []); } catch (e) { refCall('Disable', id, [false]); }
    },
    containerEmpty: function (id) {
      var entries = entriesOf(id);
      return !!entries && !entries.some(function (e) { return e && Number(e.count) > 0; });
    },
    refStands: function (id, baseDesc) { return !!id && baseOf(id) === String(baseDesc).toLowerCase(); },
    refAt: function (id, baseDesc, cell, pos, angle) {
      if (!id || baseOf(id) !== String(baseDesc).toLowerCase() || cellOf(id) !== cell) { return false; }
      try {
        var p = mp.get(id, 'pos'), a = mp.get(id, 'angle');
        for (var i = 0; i < 3; i++) { if (Math.abs(p[i] - pos[i]) > 1) { return false; } }
        var d = Math.abs((((Number(a[2]) - angle) % 360) + 540) % 360 - 180);
        return d < 0.5;
      } catch (e) { return false; }
    },
    // A door of the building standing in the building, which the server loads.
    anchorIn: function (building) {
      var P = prop();
      var doors = (P && P.doorsOf) ? P.doorsOf(building) : [];
      for (var i = 0; i < doors.length; i++) {
        var id = idOf(doors[i]) >>> 0;
        if (id && cellOf(id) === building) { return id; }
      }
      return 0;
    },
    line: function (actorId, v) {
      try { mp.set(actorId, LINE_PROPERTY, stamped(v)); } catch (e) {
        plog('furniture: could not write the line of', hex(actorId) + ':', e);
      }
    },
    show: function (actorId, v) {
      try { mp.set(actorId, PANEL_PROPERTY, stamped(v)); } catch (e) {
        plog('furniture: could not send the furniture panel to', hex(actorId) + ':', e);
      }
    }
  });

  // What a deleted character left in the register goes before anything stands a piece (#10906).
  if (typeof g.__thornswoodRelease === 'function') { g.__thornswoodRelease('furniture', g.__thornswoodFurniture.release); }

  // A server that starts, not a gamemode loaded again into a running one, takes the road's bedrolls (#8129).
  var restart = !g.__thornswoodFurnitureStartedAt;
  if (restart) { g.__thornswoodFurnitureStartedAt = Date.now(); }
  // A staff rename puts the new name on the room lists (#10894).
  (g.__thornswoodRenamed = g.__thornswoodRenamed || {}).furniture = g.__thornswoodFurniture.renamed;
  try { g.__thornswoodFurniture.standAll(restart); } catch (e) { plog('furniture: standing the pieces failed:', e); }

  // A piece is set down once its item is saved out of the pack (#4901): see packFirst.
  if (g.__thornswoodFurniturePackTimer) {
    try { clearInterval(g.__thornswoodFurniturePackTimer); } catch (e) { plog('furniture: the old pack timer would not stop:', e); }
  }
  g.__thornswoodFurniturePackTimer = setInterval(
    guard('furniturePackTick', g.__thornswoodFurniture.settle), 1000);
})();
// ==== end thornswood furniture ====


