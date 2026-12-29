// ==== thornswood placed scripts ====
/*
  WHAT A PLACED THING'S RECORD SAYS OF ITS SCRIPTS.

  Skyrim's own scripts run on the server (docs/systems/dungeon-loot.md,
  "Puzzles"), so nothing here moves a gate, a lever or a pillar (#9022). Two
  blocks still have to know what the records say before a script has run:
  dragon-claws.ts, which finds a claw's pedestal in a tier copy by its base,
  and the NPCs' walking (npc-server-runtime.ts, #9536), which asks how Skyrim
  places a gate nobody has come near since the server started.
*/
(function () {
  'use strict';
  var g = globalThis;

  // ---------------------------------------------------------------- records
  function u16(b, p) { return b[p] | (b[p + 1] << 8); }
  function u32(b, p) { return (b[p] | (b[p + 1] << 8) | (b[p + 2] << 16)) + b[p + 3] * 0x1000000; }
  function i32(b, p) { return b[p] | (b[p + 1] << 8) | (b[p + 2] << 16) | (b[p + 3] << 24); }
  function f32(b, p) { return new DataView(b.buffer, b.byteOffset + p, 4).getFloat32(0, true); }

  function lookup(id) {
    var res = mp.lookupEspmRecordById(Number(id) >>> 0);
    return (res && res.record) ? res : null;
  }
  function globalOf(res, local) {
    if (!local) { return 0; }
    return Number(res.toGlobalRecordId(local)) >>> 0;
  }

  /*
    VMAD, as the game writes it on a placed thing or a base (version 5, object
    format 2; neither carries fragments). The scripts by lower-case name,
    each property by lower-case name; an object is its runtime form id, 0 for
    none. A script the record takes off (status 2 or 3: its base carries it and
    this place does not) is null. A property type this does not know stops the
    read with a throw, because a guess at its length would misread every value
    after it.
  */
  function readVmad(res, b) {
    var p = 0;
    var version = u16(b, p); p += 2;
    var format = u16(b, p); p += 2;
    var count = u16(b, p); p += 2;
    function str() { var n = u16(b, p); p += 2; var s = ''; for (var k = 0; k < n; k++) { s += String.fromCharCode(b[p + k]); } p += n; return s; }
    function one(type) {
      var v;
      if (type === 1) {
        if (format === 2) { p += 4; v = globalOf(res, u32(b, p)); p += 4; }
        else { v = globalOf(res, u32(b, p)); p += 8; }
        return v;
      }
      if (type === 2) { return str(); }
      if (type === 3) { v = i32(b, p); p += 4; return v; }
      if (type === 4) { v = f32(b, p); p += 4; return v; }
      if (type === 5) { v = b[p] !== 0; p += 1; return v; }
      throw new Error('a script property of type ' + type);
    }
    var out = {};
    for (var i = 0; i < count; i++) {
      var name = str().toLowerCase();
      var removed = false;
      if (version >= 4) { removed = (b[p] & 2) !== 0; p += 1; }
      var props = {};
      var n = u16(b, p); p += 2;
      for (var j = 0; j < n; j++) {
        var pn = str().toLowerCase();
        var type = b[p]; p += 1;
        if (version >= 4) { p += 1; }
        if (type >= 11 && type <= 15) {
          var c = u32(b, p); p += 4;
          var arr = [];
          for (var k = 0; k < c; k++) { arr.push(one(type - 10)); }
          props[pn] = arr;
        } else {
          props[pn] = one(type);
        }
      }
      out[name] = removed ? null : props;
    }
    return out;
  }

  function fieldsOf(res, type) {
    var out = [];
    var fields = res.record.fields || [];
    for (var i = 0; i < fields.length; i++) {
      if (fields[i] && String(fields[i].type) === type) { out.push(fields[i].data); }
    }
    return out;
  }

  function scriptsOf(res) {
    var vm = res ? fieldsOf(res, 'VMAD') : [];
    return vm.length ? readVmad(res, vm[0]) : {};
  }

  /*
    The animation default2StateActivator stands this placement in as its room
    loads, when that is an open one: its startOpenAnim ("opened" for a gate)
    where its base or its place sets isOpen. '' for one that starts shut, for
    anything without that script, and for a bridge whose start raises it,
    since raised is shut.
  */
  function startPose(id) {
    var res = lookup(id);
    if (!res || String(res.record.type) !== 'REFR') { return ''; }
    var names = fieldsOf(res, 'NAME');
    var base = names.length && names[0].length >= 4 ? globalOf(res, u32(names[0], 0)) : 0;
    var onBase = base ? scriptsOf(lookup(base)).default2stateactivator : null;
    var own = scriptsOf(res).default2stateactivator;
    if (own === null || (!onBase && !own)) { return ''; }
    var props = Object.assign({}, onBase || {}, own || {});
    if (props.isopen !== true) { return ''; }
    var animation = String(props.startopenanim || 'opened');
    return /raise/i.test(animation) ? '' : animation;
  }

  g.__thornswoodPlacedScripts = { lookup: lookup, globalOf: globalOf, fieldsOf: fieldsOf, readVmad: readVmad, u32: u32,
    startPose: startPose };
})();
// ==== end thornswood placed scripts ====
