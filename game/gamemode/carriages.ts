// ==== thornswood carriages ====
/*
  CARRIAGES AND FERRIES: THE ROUTE LIST, THE FARE, AND THE ONE MOVE (#1394).

  docs/systems/carriages.md is the design and every number here is from it.
  You stand within 400 of the driver and press E on him, and a panel of his
  stops and fares opens. A ferry is 10 gold, Solstheim's own ferry included.
  A carriage is 10 to a stop in the same hold and 20 to another hold. 40 is
  only the crossing between the mainland and Solstheim, the Northern Maiden
  between Windhelm and Raven Rock (Patrick, 4 Oct, on #1394). The fare
  goes into the drop box of the hold the stop you leave from is in, as real
  gold, by itself (Patrick, 12 Oct, #2298: payFare and landFare, in the property block, through packFirst since #5908);
  until then it was only counted on that hold's ledger. A pack that is
  short does not move and loses nothing. Fast travel stays off: nothing here
  offers the map, and there is no word that skips the driver.

  THE PANEL, NOT A COMMAND (#1635; Patrick, 4 Oct: no chat commands for
  what people do). Native E activation opens the server panel; the front
  plugin can also send /ride e <id> for compatibility. The server answers by publishing that driver's stops and fares on
  PANEL_PROPERTY, which game/ui/thornswood-ride.js draws, and each stop's
  Ride button sends /ride and the stop. Nobody is told to type either line,
  and no help names /ride. A refusal is said in the chat and drawn on the
  panel, which stays up. A ride that goes closes it.

  THE MOD'S OWN RIDE DOES NOT LAND, READ IN THE FORK. MovementValidation
  in skymp5-server refuses any move a client reports that changes the cell or
  the world, or covers 4096 units or more, and sends the person back to where
  the server had them. The carriage mod's fade moves the person on their own
  machine and nowhere else, so on this server its ride ends where it began.
  So the move is the server's: one locationalData set, the call /tp and
  arriving from creation make. That is the one position change the page asks
  for, and nothing moves anybody a second time on top of it.

  WHERE THE STOPS COME FROM. The driver at every stop is a placed person in
  game/data/npc-population.json with the role transport: the collection's own
  carriage and ferry workers, read out of the plugins by
  scripts/dev/Build-NpcPopulation.py. Each row below is one of those, with its
  reference, base, world, spot and hold copied across, and
  game/tests/test-1394-fares.js fails when the two drift apart. You land on the
  driver's own spot at the other end, the way MoveTo onto an actor lands.
  Which water a ferryman works is the mod's: KmodFerryRoute1 to 4 in
  cast.json, which the mod's own page calls the North Coast, Lake Honrich,
  Lake Ilinalta and Solstheim, and a ferryman there goes to any stop on his
  water. Gjalund Salt-Sage is Dragonborn's ship between Windhelm and Raven
  Rock, the Northern Maiden.

  THORS AND ROLF, READ IN THE PLUGIN (11 Oct). They were placed from the
  mod fix's description, so their factions were read out of CFTO.esp to
  check it. Thors (KmodCarriageDriverWinterhold, 1be45a) is in
  CrimeFactionWinterhold and in no ferry route, as every carriage driver is.
  Rolf (KmodFerrymanDragonBridge, 2d4c09) is in KmodFerryRoute1Faction, the
  North Coast, and CrimeFactionHaafingar. Both rows below already said so.

  THE VILLAGE STOPS (#9248). Each of the 19 CFTO carriage road markers has
  a standing driver authored in Thornswood-Content.esp, including the roads
  near the three manor plots. game/data/village-drivers.json records the
  exact marker, the exterior cell, the NPC base and the new placement id.
  A return ride starts at that driver. The five small ferry landings still
  have no driver and retain their existing arrival markers.
  Icewater Jetty is not a route because CFTO only offers it after a special
  conversation.

  THE HOLD IS THE STOP'S, written on the row. It is never worked out from
  where the person came from, so Solitude's carriage is Solitude's whoever
  walks up to it, a ride that started at the embassy included: the embassy
  is not a hold and has no ledger (docs/systems/embassy.md).
*/
(function () {
  'use strict';
  var g = globalThis;
  function plog() {
    var a = Array.prototype.slice.call(arguments);
    a.unshift('[carriages]');
    console.log(a.join(' '));
  }

  /*
    The fares, Patrick's answers on #1394 (4 Oct). A ferry is 10, Solstheim's
    own ferry between Raven Rock, Skaal Village and Tel Mithryn included. A
    carriage is 10 to a stop in the same hold and 20 to another hold. 40 is
    only the crossing between the mainland and Solstheim.
  */
  var FARE_FERRY = 10;
  var FARE_CARRIAGE_IN_HOLD = 10;
  var FARE_CARRIAGE = 20;
  var FARE_CROSSING = 40;
  /* Solstheim's world. A ride with one end in it and the other not is the crossing. */
  var SOLSTHEIM = '800:Dragonborn.esm';

  /* The same reach as a notice board. */
  var RIDE_REACH = 400;

  var RIDE_LINES = {
    carriage: { kind: 'carriage', what: 'the carriage' },
    coast: { kind: 'ferry', what: 'the North Coast ferry' },
    honrich: { kind: 'ferry', what: 'the Lake Honrich ferry' },
    ilinalta: { kind: 'ferry', what: 'the Lake Ilinalta ferry' },
    solstheim: { kind: 'ferry', what: 'the Solstheim ferry' },
    maiden: { kind: 'ferry', what: 'the Northern Maiden' }
  };

  var RIDE_STOPS = [
    // The carriage, one in every hold.
    { key: 'carriage:whiterun', line: 'carriage', name: 'Whiterun', hold: 'whiterun', driver: 'Bjorlam',
      ref: 'bbf6d:CFTO.esp', base: '6ae98:CFTO.esp', world: '3c:Skyrim.esm',
      pos: [17527.8, -12395.6, -4753.2], rot: 108.9,
      seat: { ref: 'bbf6a:CFTO.esp', pos: [17740, -12438.1, -4740.5], rot: [0, 0, 188.1] } },
    { key: 'carriage:solitude', line: 'carriage', name: 'Solitude', hold: 'solitude', driver: 'Thaer',
      ref: 'bbf76:CFTO.esp', base: '6ae97:CFTO.esp', world: '3c:Skyrim.esm',
      pos: [-73260.4, 99388.7, -10910], rot: 60,
      seat: { ref: 'bbf79:CFTO.esp', pos: [-73113, 99517.6, -10895.2], rot: [359, 359, 142.6] } },
    { key: 'carriage:windhelm', line: 'carriage', name: 'Windhelm', hold: 'windhelm', driver: 'Alfarinn',
      ref: 'bbf6e:CFTO.esp', base: '6ae99:CFTO.esp', world: '3c:Skyrim.esm',
      pos: [136396.2, 25084.2, -12805.3], rot: 199.6,
      seat: { ref: 'bbf70:CFTO.esp', pos: [136433.5, 24821.5, -12811.1], rot: [0, -2.9, 263.6] } },
    { key: 'carriage:riften', line: 'carriage', name: 'Riften', hold: 'riften', driver: 'Sigaar',
      ref: 'bbf7f:CFTO.esp', base: '6ae96:CFTO.esp', world: '3c:Skyrim.esm',
      pos: [173633.8, -91556.8, 11131.7], rot: 319.9,
      seat: { ref: 'bbf7a:CFTO.esp', pos: [173572.1, -91340.1, 11119.7], rot: [0, 0, 85.9] } },
    { key: 'carriage:markarth', line: 'carriage', name: 'Markarth', hold: 'markarth', driver: 'Kibell',
      ref: '9d8bf:CFTO.esp', base: '6ae95:CFTO.esp', world: '3c:Skyrim.esm',
      pos: [-169393.6, 4767.4, -4098.1], rot: 0,
      seat: { ref: '9d8bc:CFTO.esp', pos: [-169460, 4979.4, -4100.7], rot: [0, 0, 79.9] } },
    { key: 'carriage:falkreath', line: 'carriage', name: 'Falkreath', hold: 'falkreath', driver: 'Tulinn',
      ref: 'bbf90:CFTO.esp', base: 'bbf8f:CFTO.esp', world: '3c:Skyrim.esm',
      pos: [-34633, -90053, -2987.1], rot: 177.6,
      seat: { ref: 'bbf81:CFTO.esp', pos: [-34690.6, -90293.9, -2963.7], rot: [1, 352, 256.9] } },
    { key: 'carriage:morthal', line: 'carriage', name: 'Morthal', hold: 'morthal', driver: 'Wilhod',
      ref: 'bbf8e:CFTO.esp', base: 'bbf8c:CFTO.esp', world: '3c:Skyrim.esm',
      pos: [-39903.4, 71131.3, -13872], rot: 0,
      seat: { ref: 'bbf89:CFTO.esp', pos: [-39850.9, 71335.3, -13869.3], rot: [358, 0.5, 97.4] } },
    { key: 'carriage:dawnstar', line: 'carriage', name: 'Dawnstar', hold: 'dawnstar', driver: 'Berud',
      ref: 'bbf91:CFTO.esp', base: 'bbf8d:CFTO.esp', world: '3c:Skyrim.esm',
      pos: [26606.7, 100962.1, -13255.7], rot: 97.4,
      seat: { ref: 'bbf83:CFTO.esp', pos: [26847.4, 100992.5, -13252.2], rot: [0, 0, 178.4] } },
    { key: 'carriage:winterhold', line: 'carriage', name: 'Winterhold', hold: 'winterhold', driver: 'Thors',
      ref: '1c355d:CFTO.esp', base: '1be45a:CFTO.esp', world: '3c:Skyrim.esm',
      pos: [110568, 99564.5, -9024], rot: 54.4,
      seat: { ref: '1aa04f:CFTO.esp', pos: [110468, 99542.5, -9024], rot: [0, 0, 142] } },
    // The North Coast ferry. Dragon Bridge is the fix's ferryman on the Karth.
    { key: 'coast:solitudelighthouse', line: 'coast', name: 'Solitude Lighthouse', hold: 'solitude', driver: 'Perius',
      ref: '14c5b:CFTO.esp', base: '14c5a:CFTO.esp', world: '3c:Skyrim.esm',
      pos: [-48717.7, 126815.7, -13954.9], rot: 165.2 },
    { key: 'coast:solitude', line: 'coast', name: 'Solitude', hold: 'solitude', driver: 'Jolf',
      ref: 'fb18:CFTO.esp', base: 'aa08:CFTO.esp', world: '3c:Skyrim.esm',
      pos: [-63395.9, 94449.8, -13886], rot: 63 },
    { key: 'coast:dragonbridge', line: 'coast', name: 'Dragon Bridge', hold: 'solitude', driver: 'Rolf',
      ref: '2d4c0a:CFTO.esp', base: '2d4c09:CFTO.esp', world: '3c:Skyrim.esm',
      pos: [-98560.9, 79317.5, -13937.9], rot: 319.9 },
    { key: 'coast:morthal', line: 'coast', name: 'Morthal', hold: 'morthal', driver: 'Radding',
      ref: 'aa0c:CFTO.esp', base: 'aa0b:CFTO.esp', world: '3c:Skyrim.esm',
      pos: [-36995.1, 65794.9, -13940.7], rot: 189.1 },
    { key: 'coast:dawnstar', line: 'coast', name: 'Dawnstar', hold: 'dawnstar', driver: 'Harlaug',
      ref: '14ca2:CFTO.esp', base: 'aa07:CFTO.esp', world: '3c:Skyrim.esm',
      pos: [31548.2, 105974.5, -13913.5], rot: 308.4 },
    { key: 'coast:winterhold', line: 'coast', name: 'Winterhold', hold: 'winterhold', driver: 'Jollsen',
      ref: '153f0c:CFTO.esp', base: '158ffc:CFTO.esp', world: '3c:Skyrim.esm',
      pos: [102132.8, 113494, -13955], rot: 149 },
    { key: 'coast:windhelm', line: 'coast', name: 'Windhelm', hold: 'windhelm', driver: 'Gort',
      ref: 'fb1b:CFTO.esp', base: 'aa09:CFTO.esp', world: '3c:Skyrim.esm',
      pos: [140249.9, 34021.2, -13934.7], rot: 225 },
    // The Lake Honrich ferry.
    { key: 'honrich:riften', line: 'honrich', name: 'Riften', hold: 'riften', driver: 'Heirmir',
      ref: 'fb29:CFTO.esp', base: 'fb28:CFTO.esp', world: '3c:Skyrim.esm',
      pos: [167248.5, -96459.3, 10688], rot: 270 },
    { key: 'honrich:heartwoodmill', line: 'honrich', name: 'Heartwood Mill', hold: 'riften', driver: 'Thalldar',
      ref: 'fb25:CFTO.esp', base: 'fb24:CFTO.esp', world: '3c:Skyrim.esm',
      pos: [134591.4, -95769.6, 10668.8], rot: 90 },
    { key: 'honrich:ivarstead', line: 'honrich', name: 'Ivarstead', hold: 'riften', driver: 'Haennr',
      ref: '14c53:CFTO.esp', base: '14c52:CFTO.esp', world: '3c:Skyrim.esm',
      pos: [77503.8, -68732.0, 10655.9], rot: 256.9 },
    // The Lake Ilinalta ferry.
    { key: 'ilinalta:brittleshinpass', line: 'ilinalta', name: 'Brittleshin Pass', hold: 'falkreath', driver: 'Rinlen',
      ref: '2e1e7:CFTO.esp', base: '2e1e6:CFTO.esp', world: '3c:Skyrim.esm',
      pos: [-19319.6, -54007.7, 637.1], rot: 137.5 },
    { key: 'ilinalta:guardianstones', line: 'ilinalta', name: 'Guardian Stones', hold: 'falkreath', driver: 'Bryst',
      ref: '332f6:CFTO.esp', base: '332f5:CFTO.esp', world: '3c:Skyrim.esm',
      pos: [124.1, -60292.9, 608], rot: 143.2 },
    { key: 'ilinalta:halfmoonmill', line: 'ilinalta', name: 'Half-Moon Mill', hold: 'falkreath', driver: 'Hisygg',
      ref: '332ef:CFTO.esp', base: '332ed:CFTO.esp', world: '3c:Skyrim.esm',
      pos: [-40803.1, -57902.2, 814.6], rot: 97.4 },
    // The Solstheim ferry.
    { key: 'solstheim:ravenrock', line: 'solstheim', name: 'Raven Rock', hold: 'ravenrock', driver: 'Maslyn',
      ref: '14c6f:CFTO.esp', base: '14c6e:CFTO.esp', world: '800:Dragonborn.esm',
      pos: [28344.6, 34630.7, 306.5], rot: 122.2 },
    { key: 'solstheim:telmithryn', line: 'solstheim', name: 'Tel Mithryn', hold: 'ravenrock', driver: 'Bildul',
      ref: '14c79:CFTO.esp', base: '14c78:CFTO.esp', world: '800:Dragonborn.esm',
      pos: [72037.3, 20210.9, 305.7], rot: 182.4 },
    { key: 'solstheim:skaalvillage', line: 'solstheim', name: 'Skaal Village', hold: 'ravenrock', driver: 'Gauldis',
      ref: '14c6d:CFTO.esp', base: '14c6c:CFTO.esp', world: '800:Dragonborn.esm',
      pos: [79945.4, 70832.3, 308], rot: 91.7 },
    // The Northern Maiden, Gjalund Salt-Sage's ship.
    { key: 'maiden:windhelm', line: 'maiden', name: 'Windhelm', hold: 'windhelm', driver: 'Gjalund Salt-Sage',
      ref: '182af:Dragonborn.esm', base: '182ae:Dragonborn.esm', world: '3c:Skyrim.esm',
      pos: [141310, 34083.7, -13995.5], rot: 353.4 },
    { key: 'maiden:ravenrock', line: 'maiden', name: 'Raven Rock', hold: 'ravenrock', driver: 'Gjalund Salt-Sage',
      ref: '2582c:Dragonborn.esm', base: '2582b:Dragonborn.esm', world: '800:Dragonborn.esm',
      pos: [28928.7, 33144.2, 309.9], rot: 73.1 },
    // Villages with authored standing drivers at CFTO road markers (#9248).
    { key: "carriage:darkwatercrossing", line: 'carriage', name: "Darkwater Crossing", hold: "windhelm", driver: "Annekke Crag-Jumper",
      ref: "28000:Thornswood-Content.esp", base: "13666:Skyrim.esm", marker: "b6e4b:CFTO.esp", world: "3c:Skyrim.esm",
      pos: [120550.3, -34049.0, -9731.4], rot: 108.9 },
    { key: "carriage:kynesgrove", line: 'carriage', name: "Kynesgrove", hold: "windhelm", driver: "Roggi Knot-Beard",
      ref: "28001:Thornswood-Content.esp", base: "1403f:Skyrim.esm", marker: "b6e4c:CFTO.esp", world: "3c:Skyrim.esm",
      pos: [134183.8, 11545.6, -12425.2], rot: 91.7 },
    { key: "carriage:mixwatermill", line: 'carriage', name: "Mixwater Mill", hold: "windhelm", driver: "Gilfre",
      ref: "28002:Thornswood-Content.esp", base: "1367a:Skyrim.esm", marker: "b6e4d:CFTO.esp", world: "3c:Skyrim.esm",
      pos: [107035.5, -6730.4, -12931.2], rot: 51.6 },
    { key: "carriage:karthwasten", line: 'carriage', name: "Karthwasten", hold: "markarth", driver: "Ainethach",
      ref: "28003:Thornswood-Content.esp", base: "13b69:Skyrim.esm", marker: "b6e50:CFTO.esp", world: "3c:Skyrim.esm",
      pos: [-130993.1, 39383.7, -6394.7], rot: 268.3 },
    { key: "carriage:oldhroldan", line: 'carriage', name: "Old Hroldan", hold: "markarth", driver: "Eydis",
      ref: "28004:Thornswood-Content.esp", base: "13b77:Skyrim.esm", marker: "b6e52:CFTO.esp", world: "3c:Skyrim.esm",
      pos: [-109633.1, -13019.9, -5908.6], rot: 308.4 },
    { key: "carriage:soljundssinkhole", line: 'carriage', name: "Soljund's Sinkhole", hold: "markarth", driver: "Perth",
      ref: "28005:Thornswood-Content.esp", base: "1996c:Skyrim.esm", marker: "b6e51:CFTO.esp", world: "3c:Skyrim.esm",
      pos: [-115870.9, 5902.0, -5229.6], rot: 308.4 },
    { key: "carriage:dragonbridge", line: 'carriage', name: "Dragon Bridge", hold: "solitude", driver: "Faida",
      ref: "28006:Thornswood-Content.esp", base: "19a28:Skyrim.esm", marker: "b6e53:CFTO.esp", world: "3c:Skyrim.esm",
      pos: [-100960.0, 81165.4, -12555.3], rot: 337.1 },
    { key: "carriage:thalmorembassy", line: 'carriage', name: "Thalmor Embassy", hold: "solitude", driver: "Ondolemar",
      ref: "28007:Thornswood-Content.esp", base: "133af:Skyrim.esm", marker: "b6e54:CFTO.esp", world: "3c:Skyrim.esm",
      pos: [-78863.2, 110918.8, -2576.0], rot: 337.1 },
    { key: "carriage:rorikstead", line: 'carriage', name: "Rorikstead", hold: "whiterun", driver: "Erik",
      ref: "28008:Thornswood-Content.esp", base: "350a7:Skyrim.esm", marker: "b6e55:CFTO.esp", world: "3c:Skyrim.esm",
      pos: [-82477.9, 5177.2, -4608.1], rot: 314.2 },
    { key: "carriage:riverwood", line: 'carriage', name: "Riverwood", hold: "whiterun", driver: "Alvor",
      ref: "28009:Thornswood-Content.esp", base: "13475:Skyrim.esm", marker: "b6e4e:CFTO.esp", world: "3c:Skyrim.esm",
      pos: [23877.3, -42735.3, -25.0], rot: 212.0 },
    { key: "carriage:ivarstead", line: 'carriage', name: "Ivarstead", hold: "riften", driver: "Wilhelm",
      ref: "2800a:Thornswood-Content.esp", base: "136bb:Skyrim.esm", marker: "b6e56:CFTO.esp", world: "3c:Skyrim.esm",
      pos: [75864.0, -60417.1, 10514.4], rot: 180.0 },
    { key: "carriage:shorsstone", line: 'carriage', name: "Shor's Stone", hold: "riften", driver: "Filnjar",
      ref: "2800b:Thornswood-Content.esp", base: "136c3:Skyrim.esm", marker: "b6e57:CFTO.esp", world: "3c:Skyrim.esm",
      pos: [163069.5, -62681.1, 7520.0], rot: 22.9 },
    { key: "carriage:heartwoodmill", line: 'carriage', name: "Heartwood Mill", hold: "riften", driver: "Grosta",
      ref: "2800c:Thornswood-Content.esp", base: "19c00:Skyrim.esm", marker: "b6e58:CFTO.esp", world: "3c:Skyrim.esm",
      pos: [130433.1, -95544.9, 10899.3], rot: 67.8 },
    { key: "carriage:nightgateinn", line: 'carriage', name: "Nightgate Inn", hold: "dawnstar", driver: "Hadring",
      ref: "2800d:Thornswood-Content.esp", base: "13627:Skyrim.esm", marker: "b6e59:CFTO.esp", world: "3c:Skyrim.esm",
      pos: [72671.6, 49446.2, -6221.8], rot: 149.0 },
    { key: "carriage:heljarchenhall", line: 'carriage', name: "Heljarchen Hall", hold: "dawnstar", driver: "Torsten Cruel-Sea",
      ref: "2800e:Thornswood-Content.esp", base: "14136:Skyrim.esm", marker: "cb328:CFTO.esp", world: "3c:Skyrim.esm",
      pos: [31136.9, 36138.5, -6951.1], rot: 0.0 },
    { key: "carriage:stonehills", line: 'carriage', name: "Stonehills", hold: "morthal", driver: "Talib",
      ref: "2800f:Thornswood-Content.esp", base: "13609:Skyrim.esm", marker: "b6e5a:CFTO.esp", world: "3c:Skyrim.esm",
      pos: [-8570.0, 64733.7, -11604.0], rot: 114.6 },
    { key: "carriage:windstadmanor", line: 'carriage', name: "Windstad Manor", hold: "morthal", driver: "Bralsa Drel",
      ref: "28010:Thornswood-Content.esp", base: "18f15:Dragonborn.esm", marker: "cb327:CFTO.esp", world: "3c:Skyrim.esm",
      pos: [-25235.4, 97694.7, -13407.7], rot: 34.4 },
    { key: "carriage:halfmoonmill", line: 'carriage', name: "Half-Moon Mill", hold: "falkreath", driver: "Hert",
      ref: "28011:Thornswood-Content.esp", base: "1367c:Skyrim.esm", marker: "b6e4f:CFTO.esp", world: "3c:Skyrim.esm",
      pos: [-42393.2, -60582.3, 877.0], rot: 314.2 },
    { key: "carriage:lakeviewmanor", line: 'carriage', name: "Lakeview Manor", hold: "falkreath", driver: "Mathies",
      ref: "28012:Thornswood-Content.esp", base: "1364e:Skyrim.esm", marker: "cb326:CFTO.esp", world: "3c:Skyrim.esm",
      pos: [-9304.6, -71435.0, 2435.8], rot: 348.0 },
    // Where a ferry puts you down and nobody drives from (#1394).
    { key: 'coast:frostflowlighthouse', line: 'coast', name: 'Frostflow Lighthouse', hold: 'winterhold',
      marker: '38411:CFTO.esp', world: '3c:Skyrim.esm',
      pos: [56529.5, 102638.0, -13949.2], rot: 159.5 },
    { key: 'honrich:honeyside', line: 'honrich', name: 'Honeyside', hold: 'riften',
      marker: '14c8e:CFTO.esp', world: '3c:Skyrim.esm',
      pos: [171196.3, -93246.3, 10688.0], rot: 97.4 },
    { key: 'ilinalta:ilinaltasdeep', line: 'ilinalta', name: "Ilinalta's Deep", hold: 'falkreath',
      marker: '3840e:CFTO.esp', world: '3c:Skyrim.esm',
      pos: [-31504.5, -48740.8, 662.0], rot: 68.8 },
    { key: 'solstheim:bujoldsretreat', line: 'solstheim', name: "Bujold's Retreat", hold: 'ravenrock',
      marker: '3840d:CFTO.esp', world: '800:Dragonborn.esm',
      pos: [82535.0, 59126.0, 292.4], rot: 274.1 },
    { key: 'solstheim:northshorelanding', line: 'solstheim', name: 'Northshore Landing', hold: 'ravenrock',
      marker: '3840c:CFTO.esp', world: '800:Dragonborn.esm',
      pos: [21277.0, 91639.9, 305.2], rot: 114.6 }
  ];

  /*
    THE DRIVER SITS ON HIS CARRIAGE, WHERE EACH GAME SITS HIM (#6620). Read
    out of the plugins and the game's archive on 7 Dec 2026 (Thornswood-Ops
    issues/6620.md, issues/6620-read-driver-seats.js): every coach driver CFTO
    places has one AI package, Skyrim's CartDriverOnCart, whose target is the
    driver's own linked reference (PTDA type 3), and that reference is the
    CartFurnitureDriver seat of his carriage, 100 to 265 units from where he
    is placed. So each game sits him on that seat. Until this the server took
    him as a walker at his placed spot and moved him there with translateTo,
    which carries a sitting actor along in his seat's pose: he sat on the air
    beside the carriage, and walked about it sitting. Now the server holds him
    where the seat puts him, and never walks him, so the game and the server
    say the same place.

    seat is the seat's placement as its winning plugin has it (rot in
    degrees, as the editor shows it). Where it puts a sitting actor is the
    seat model's one furniture marker, CartFurnDriver01.nif's
    BSFurnitureMarkerNode: 132.35 straight up, heading 0, a sitting entry.
    The marker turns with the seat, the same turn modelPointAt in
    scripts/dev/Build-FireTable.js takes a model point out into the world by
    (the pinned CommonLib's NiMatrix3::SetEulerAnglesXYZ).
  */
  var CART_DRIVER_SITS = [0, 0, 132.35];

  function modelPointAt(pos, rotDegrees, at) {
    var r = rotDegrees.map(function (d) { return d * Math.PI / 180; });
    var sx = Math.sin(r[0]), cx = Math.cos(r[0]);
    var sy = Math.sin(r[1]), cy = Math.cos(r[1]);
    var sz = Math.sin(r[2]), cz = Math.cos(r[2]);
    var u = [cy * cz, sx * sy * cz - cx * sz, cx * sy * cz + sx * sz];
    var v = [cy * sz, sx * sy * sz + cx * cz, cx * sy * sz - sx * cz];
    var n = [-sy, sx * cy, cx * cy];
    return [0, 1, 2].map(function (k) {
      return pos[k] + at[0] * u[k] + at[1] * v[k] + at[2] * n[k];
    });
  }

  /* Each seated driver's reference, and where and which way he sits. */
  var DRIVER_SEATS = {};
  RIDE_STOPS.forEach(function (stop) {
    if (!stop.seat) { return; }
    DRIVER_SEATS[stop.ref] = {
      seat: stop.seat.ref, world: stop.world,
      pos: modelPointAt(stop.seat.pos, stop.seat.rot, CART_DRIVER_SITS),
      rot: [0, 0, stop.seat.rot[2]]
    };
  });

  var HOLD_NAMES = {
    whiterun: 'Whiterun', solitude: 'Solitude', riften: 'Riften', markarth: 'Markarth',
    windhelm: 'Windhelm', falkreath: 'Falkreath', morthal: 'Morthal', dawnstar: 'Dawnstar',
    winterhold: 'Winterhold', ravenrock: 'Raven Rock'
  };

  // The published fare controls, separate from the world and its ledger.
  var DEFAULT_FARES = { ferry:10, crossing:40, within:10, between:20 };
  var rideRules = { fares: DEFAULT_FARES, shares: {}, holds: {}, stopped: {} };
  var rulesFile = null, rulesBroken = false;
  function cleanRules(value) {
    if (!value || !value.fares || !value.shares || !value.holds || !value.stopped) return null;
    var whole = function (n) { return Number.isSafeInteger(n) && n >= 1 && n <= 1000000; };
    if (!Object.keys(DEFAULT_FARES).every(function (k) { return whole(value.fares[k]); })) return null;
    if (!Object.keys(value.shares).every(function (k) {
      var a = value.shares[k];
      return Object.prototype.hasOwnProperty.call(DEFAULT_FARES,k) && Array.isArray(a) && a.length === 3 &&
        a.every(function (n) { return Number.isInteger(n) && n >= 0 && n <= 100; }) && a[0]+a[1]+a[2]===100;
    })) return null;
    if (!Object.keys(value.holds).every(function (k) {
      return Object.prototype.hasOwnProperty.call(HOLD_NAMES,k) && Array.isArray(value.holds[k]) &&
        value.holds[k].length===3 && value.holds[k].every(whole);
    })) return null;
    if (!Object.keys(value.stopped).every(function (k) { return !!stopByKey(k) && value.stopped[k]===true; })) return null;
    return value;
  }
  /* ONE SHOT, 22 Dec 2026, deleted in the next release: a hold's own fares had no ferry fare, so they get the one it paid. */
  function addFerryFares(value) {
    if (value && value.fares && value.holds) {
      Object.keys(value.holds).forEach(function (k) {
        if (Array.isArray(value.holds[k]) && value.holds[k].length===2) value.holds[k].push(value.fares.ferry);
      });
    }
    return value;
  }
  if (typeof require === 'function') try {
    var fs = require('fs'), path = require('path');
    var cfg = JSON.parse(fs.readFileSync('server-settings.json','utf8').replace(/^\uFEFF/,''));
    rulesFile = path.join(cfg.privDir || 'private','ride-rules.json');
    if (fs.existsSync(rulesFile)) {
      rideRules = cleanRules(addFerryFares(JSON.parse(fs.readFileSync(rulesFile,'utf8'))));
      if (!rideRules) { rulesBroken = true; plog('ride rules unreadable; fares are unavailable'); }
    }
  } catch (e) {
    if (!(e && e.code === 'ENOENT')) { rulesBroken = true; plog('ride rules unavailable:', e); }
  }
  function saveRules(next) {
    if (rulesBroken || !rulesFile || !cleanRules(next) || typeof mp.writeFileWhole !== 'function') return false;
    try { mp.writeFileWhole(rulesFile, JSON.stringify(next)); rideRules = next; return true; }
    catch (e) { plog('could not save ride rules:', e); return false; }
  }
  function fareRuleAllowed(pid){var policy=g.__thornswoodStaffPermissions;return policy?policy.allows(pid,'rules','admin'):!!(g.__thornswoodCommandRoles&&g.__thornswoodCommandRoles.admin(pid));}
  function fareRuleRows(pid){
    if(!fareRuleAllowed(pid)||rulesBroken||!rideRules)return null;
    return Object.keys(DEFAULT_FARES).map(function(key){return {key:key,amount:rideRules.fares[key],shares:(rideRules.shares[key]||[33,33,34]).slice()};});
  }
  function setFareRule(pid,key,expected,amount,shares){
    var rows=fareRuleRows(pid), row=rows&&rows.find(r=>r.key===key);
    if(!row||!Array.isArray(expected)||JSON.stringify([row.amount].concat(row.shares))!==JSON.stringify(expected)||!Array.isArray(shares))return false;
    var next=JSON.parse(JSON.stringify(rideRules));next.fares[key]=amount;next.shares[key]=shares.slice();
    return saveRules(next);
  }
  /*
    WHAT A HOLD ASKS FOR RIDES THAT LEAVE IT, set on its court's Taxes page:
    a carriage inside the hold, a carriage to another, and a ferry (Patrick,
    R122: the court sets them, with the staff default beside each). The
    crossing to Solstheim is staff's alone.
  */
  function defaultHoldFares() { return [rideRules.fares.within,rideRules.fares.between,rideRules.fares.ferry]; }
  function holdFares(hold) {
    if (rulesBroken || !rideRules || !Object.prototype.hasOwnProperty.call(HOLD_NAMES,hold)) return null;
    return { fares:(rideRules.holds[hold] || defaultHoldFares()).slice(), defaults:defaultHoldFares() };
  }
  /* The staff default again when they are the same as it, so a new default reaches the hold. */
  function setHoldFares(hold,fares) {
    if (!holdFares(hold)) return false;
    var next=JSON.parse(JSON.stringify(rideRules));
    if (JSON.stringify(fares)===JSON.stringify(defaultHoldFares())) delete next.holds[hold];
    else next.holds[hold]=fares;
    return saveRules(next);
  }
  function fareKind(from,to) {
    if ((from.world === SOLSTHEIM) !== (to.world === SOLSTHEIM)) return 'crossing';
    if (RIDE_LINES[from.line].kind === 'ferry') return 'ferry';
    return from.hold === to.hold ? 'within' : 'between';
  }
  var CARRIAGE_INTERVAL = 120000;
  function departureWait() { return CARRIAGE_INTERVAL - (Date.now() % CARRIAGE_INTERVAL); }
  function ferryMinutes(from,to) {
    if (fareKind(from,to)==='crossing') return 45;
    return Math.max(2,Math.ceil(apart(from.pos,to.pos)/15000));
  }
  function stopped(stop) { return !!(rideRules && rideRules.stopped[stop.key]); }
  function lastStop(actorId) {
    try { return String(mp.get(actorId,'thornswoodLastRide') || ''); } catch (e) { return ''; }
  }
  function farePanel(actorId,profileId,mode,hold,note) {
    var staff = g.__thornswoodStaffPermissions?g.__thornswoodStaffPermissions.allows(profileId,'world','staff'):typeof g.__thornswoodIsStaff === 'function' && g.__thornswoodIsStaff(profileId);
    if (!staff) return {open:false};
    if (rulesBroken || !rideRules) return { open:true, mode:mode, note:'Ride rules are unavailable.', hold:hold };
    return { open:true, mode:mode, note:note || '', hold:hold, title:'Carriages and ferries',
      holdNames: HOLD_NAMES,
      rules: rideRules,
      drivers: RIDE_STOPS.filter(function(s){return !!s.driver;}).map(function(s){return {key:s.key,name:s.name,hold:HOLD_NAMES[s.hold],driver:s.driver,stopped:stopped(s)};}) };
  }
  function control(parts,actorId,profileId,toProfile) {
    var mode = String(parts[1] || ''), hold = String(parts[2] || ''), op = String(parts[3] || '');
    if (mode!=='staff') return false;
    var view = farePanel(actorId,profileId,mode,hold);
    if (!view.open) { toProfile(profileId,'This fare panel is not yours.'); return true; }
    if (!rideRules || rulesBroken) { show(actorId,view); return true; }
    if (!op) { show(actorId,view); return true; }
    var next = JSON.parse(JSON.stringify(rideRules));
    var key = parts[4];
    if (op==='stop' && stopByKey(key) && stopByKey(key).driver) next.stopped[key]=true;
    else if(op==='start' && stopByKey(key)) delete next.stopped[key];
    else if(op==='hold-fares' && parts.length===8 && Object.prototype.hasOwnProperty.call(HOLD_NAMES,key)) next.holds[key]=[Number(parts[5]),Number(parts[6]),Number(parts[7])];
    else if(op==='hold-default' && parts.length===5 && Object.prototype.hasOwnProperty.call(HOLD_NAMES,key)) delete next.holds[key];
    else if(op==='fares' && parts.length===9 && Object.prototype.hasOwnProperty.call(DEFAULT_FARES,key)) {
      next.fares[key]=Number(parts[5]); next.shares[key]=[Number(parts[6]),Number(parts[7]),Number(parts[8])];
    } else { show(actorId,farePanel(actorId,profileId,mode,hold,'Unknown change.')); return true; }
    var ok=saveRules(next);
    show(actorId,farePanel(actorId,profileId,mode,hold,ok?'Saved.':'The change was refused. Check the fare and percentages.'));
    return true;
  }

  function stopByKey(key) {
    for (var i = 0; i < RIDE_STOPS.length; i++) {
      if (RIDE_STOPS[i].key === key) { return RIDE_STOPS[i]; }
    }
    return null;
  }

  function stopByBase(base) {
    var want = String(base || '').toLowerCase();
    if (!want) { return null; }
    for (var i = 0; i < RIDE_STOPS.length; i++) {
      if (RIDE_STOPS[i].base && RIDE_STOPS[i].base.toLowerCase() === want) { return RIDE_STOPS[i]; }
    }
    return null;
  }

  /** The gold for a ride, or 0 when the list has no such ride. */
  function fare(from, to) {
    if (!from || !to || from === to || from.line !== to.line) { return 0; }
    // Nobody drives from a stop with no driver standing at it.
    if (!from.driver) { return 0; }
    var line = Object.prototype.hasOwnProperty.call(RIDE_LINES, from.line) ? RIDE_LINES[from.line] : null;
    if (!line) { return 0; }
    if (rulesBroken || stopped(from)) return 0;
    var kind = fareKind(from,to), rates = rideRules.holds[from.hold];
    if (rates && kind==='within') return rates[0];
    if (rates && kind==='between') return rates[1];
    if (rates && kind==='ferry') return rates[2];
    return rideRules.fares[kind];
  }

  /** Every stop this one's driver goes to. */
  function destinations(from) {
    var out = [];
    for (var i = 0; i < RIDE_STOPS.length; i++) {
      if (fare(from, RIDE_STOPS[i]) > 0) { out.push(RIDE_STOPS[i]); }
    }
    return out;
  }

  /** Where something is: its cell or world and its point, or null. */
  function placeOf(id, knownCell) {
    var cell = knownCell, pos = null;
    if (cell === undefined) { try { cell = mp.get(id, 'worldOrCellDesc'); } catch (e) { return null; } }
    try { pos = mp.get(id, 'pos'); } catch (e) { return null; }
    if (typeof cell !== 'string' || !cell || !pos || pos.length !== 3) { return null; }
    var p = [Number(pos[0]), Number(pos[1]), Number(pos[2])];
    if (!p.every(Number.isFinite)) { return null; }
    return { cell: cell, pos: p };
  }

  function apart(a, b) {
    var dx = a[0] - b[0], dy = a[1] - b[1], dz = a[2] - b[2];
    return Math.sqrt(dx * dx + dy * dy + dz * dz);
  }

  /*
    Somebody pressed E on a driver, and the front plugin said which one.
    Believed only as far as the server can check it: the actor has to be one
    of the drivers on the list, by its base, and the person has to be within
    reach of where that actor is now. Null when it is not a driver at all.

    A press lasts for as long as that driver is within reach. The panel it
    opens stays up that long (the front plugin closes it when you walk off),
    so its Ride has to mean him for as long, even for a driver who has
    wandered off his spot. Out of his reach, or with him gone, it is
    forgotten.
  */
  var pressedBy = {};

  /*
    WHAT A PRESS FOUND IS SAID (#4581). Every press on a driver that people
    made from 15 to 27 November reached this server as /ride e with the
    driver's own id (Read-RideLines, the chat logs), and not one opened the
    panel, while the server said nothing about any of them. So each press
    says here which of the three ways it went, with what decided it: the
    base the server read for that id when it is no driver's, where both
    stood when he was out of reach, and the stop when his panel was sent.
    One line a press, and a press is somebody's E.
  */
  function pressSaid(driverId, actorId, what) {
    plog('E on ' + (Number(driverId) >>> 0).toString(16) + ' by ' + (Number(actorId) >>> 0).toString(16) + ': ' + what);
  }

  function placeSaid(p) {
    return p ? p.cell + ' ' + p.pos.map(Math.round).join(',') : 'nowhere the server can read';
  }

  function pressDriver(actorId, driverId, knownBase) {
    var base = knownBase === undefined ? '' : String(knownBase || ''), why = '';
    if (knownBase === undefined) {
      try { base = String(mp.get(driverId, 'baseDesc') || ''); } catch (e) { base = ''; why = String(e && e.message || e); }
    }
    var stop = stopByBase(base);
    if (stop && stop.marker && stop.ref) {
      var authored = 0;
      try { authored = Number(mp.getIdFromDesc(stop.ref)) || 0; } catch (e) { plog('village driver unavailable:',e); }
      if (authored !== driverId) stop = null;
    }
    if (!stop) {
      pressSaid(driverId, actorId, 'no driver, its base is ' + (base || 'unreadable' + (why ? ' (' + why + ')' : '')));
      return null;
    }
    var me = placeOf(actorId), them = placeOf(driverId);
    if (!me || !them || me.cell !== them.cell || apart(me.pos, them.pos) > RIDE_REACH) {
      pressSaid(driverId, actorId, stop.driver + ' at ' + stop.key + ' is out of reach: the person at ' + placeSaid(me) +
                ', the driver at ' + placeSaid(them) + (me && them && me.cell === them.cell ? ', ' + Math.round(apart(me.pos, them.pos)) + ' apart' : ''));
      return { stop: stop, far: true };
    }
    pressSaid(driverId, actorId, stop.driver + ' at ' + stop.key + ', ' + Math.round(apart(me.pos, them.pos)) + ' apart: the panel is sent');
    pressedBy[actorId] = { stop: stop.key, driver: driverId, at: Date.now() };
    return { stop: stop, far: false };
  }

  /** The stop this person is standing at, or null. */
  function stopHere(actorId) {
    var me = placeOf(actorId);
    if (!me) { return null; }
    var p = Object.prototype.hasOwnProperty.call(pressedBy, actorId) ? pressedBy[actorId] : null;
    if (p) {
      var s = stopByKey(p.stop);
      var them = placeOf(p.driver);
      var base = '';
      try { base = String(mp.get(p.driver, 'baseDesc') || ''); } catch (e) { base = ''; }
      if (s && them && stopByBase(base) === s && them.cell === me.cell &&
          apart(me.pos, them.pos) <= RIDE_REACH && (!s.marker || !s.ref || driverNow(s))) {
        return s;
      }
      delete pressedBy[actorId];
    }
    /*
      Otherwise the driver himself, or his spot. The population block keeps a
      kept driver on his own placed reference, so the server can read where he
      stands now; a driver it cannot read is measured from his spot.
    */
    var best = null, bestD = RIDE_REACH;
    for (var i = 0; i < RIDE_STOPS.length; i++) {
      var stop = RIDE_STOPS[i];
      if (!stop.driver || stop.world !== me.cell) { continue; }
      var d = apart(me.pos, stop.pos);
      var live = driverNow(stop);
      if (live && live.cell === me.cell) { d = Math.min(d, apart(me.pos, live.pos)); }
      if (d <= bestD) { bestD = d; best = stop; }
    }
    return best;
  }

  function driverNow(stop) {
    var id = 0;
    try { id = Number(mp.getIdFromDesc(stop.ref)) || 0; } catch (e) { id = 0; }
    return id > 0 ? placeOf(id) : null;
  }

  function simple(text) {
    return String(text || '').toLowerCase().replace(/[^a-z]/g, '');
  }

  /* The stop they named, out of the ones this driver goes to: the whole name,
     or the start of exactly one. */
  function pick(list, wanted) {
    var w = simple(wanted);
    if (!w) { return null; }
    var i;
    for (i = 0; i < list.length; i++) {
      if (simple(list[i].name) === w) { return list[i]; }
    }
    var hits = [];
    for (i = 0; i < list.length; i++) {
      if (simple(list[i].name).indexOf(w) === 0) { hits.push(list[i]); }
    }
    return hits.length === 1 ? hits[0] : null;
  }

  /*
    THE PANEL'S VIEW, seen by its owner only, the way the repair and the
    merchant panels' are. The owner's script hands it to the page, and
    game/ui/thornswood-ride.js draws it. A view with open set asks for the
    panel (the front plugin opens it once the mod's own conversation has
    closed), and open false closes it. at moves on every send, so a second
    press draws it again even when nothing in it changed.
  */
  var PANEL_PROPERTY = 'thornswoodRideView';
  var panelScript = [
    '(function(){',
    '  try {',
    '    var v = ctx.value;',
    '    if (!v || typeof v !== "object") { return; }',
    '    var st = ctx.state;',
    '    if (!st) { return; }',
    '    if (st.thornswoodRideAt === v.at) { return; }',
    '    st.thornswoodRideAt = v.at;',
    '    var body = JSON.stringify(v);',
    '    var src = "(function(){try{" +',
    '      "var d=" + body + ";window.thornswoodRideView=d;" +',
    '      "if(window.thornswoodRide&&window.thornswoodRide.setData){window.thornswoodRide.setData(d);}" +',
    '      "}catch(e){}})();";',
    '    try { ctx.sp.browser.executeJavaScript(src); } catch (e) { }',
    '  } catch (e) { }',
    '})();'
  ].join('\n');
  try {
    mp.makeProperty(PANEL_PROPERTY, {
      isVisibleByOwner: true, isVisibleByNeighbors: false,
      updateOwner: panelScript, updateNeighbor: ''
    });
  } catch (e) { /* made by an earlier load. harmless. */ }

  /** What the panel shows at this stop: the driver, his stops and their fares. */
  function panelView(from, note, actorId) {
    var list = destinations(from);
    var stops = [];
    for (var i = 0; i < list.length; i++) { stops.push({ name: list[i].name, key: list[i].key, hold: HOLD_NAMES[list[i].hold], driver:list[i].driver || '', fare: fare(from, list[i]), minutes:RIDE_LINES[from.line].kind==='ferry'?ferryMinutes(from,list[i]):0 }); }
    return {
      open: true, driver: from.driver, what: RIDE_LINES[from.line].what, from: from.name,
      ledger: HOLD_NAMES[from.hold] || from.hold, hold: HOLD_NAMES[from.hold], gold: actorId ? goldOn(actorId) : null, stops: stops, note: note || (stopped(from)?'This driver is stopped by staff.':''), last: actorId ? lastStop(actorId) : '', ferry:RIDE_LINES[from.line].kind==='ferry', leavesMs:RIDE_LINES[from.line].kind==='carriage'?departureWait():0
    };
  }

  try { mp.makeProperty('thornswoodLastRide',{isVisibleByOwner:false,isVisibleByNeighbors:false,updateOwner:'',updateNeighbor:''}); }
  catch (e) { plog('last ride property unavailable:', e); }
  var shownAt = 0;
  function show(actorId, view) {
    var payload = JSON.parse(JSON.stringify(view));
    var pressed = pressedBy[actorId], stop = pressed && stopByKey(pressed.stop);
    if (payload.open && !payload.mode && stop && stop.name === payload.from) {
      payload.driverId = pressed.driver;
    }
    shownAt = Math.max(Date.now(), shownAt + 1);
    payload.at = shownAt;
    try { mp.set(actorId, PANEL_PROPERTY, payload); } catch (e) {
      plog('could not send the ride panel to', Number(actorId).toString(16) + ':', e);
    }
  }

  /* The coin this person carries, as the panel shows it. */
  function goldOn(actorId) {
    try {
      return ((mp.get(actorId, 'inventory') || {}).entries || []).reduce(function (n, e) {
        return n + (e && e.baseId === 0x0000000F ? Number(e.count) || 0 : 0);
      }, 0);
    } catch (e) { return null; }
  }

  /* Whether the pack can pay, by the same test the fare's goldCut makes: one
     stack of coin with the whole fare in it. Read only. */
  function canPay(actorId, amount) {
    var inv = null;
    try { inv = mp.get(actorId, 'inventory'); } catch (e) { return false; }
    var entries = (inv && inv.entries) || [];
    for (var i = 0; i < entries.length; i++) {
      var e = entries[i];
      if (e && e.baseId === 0x0000000F && (Number(e.count) || 0) >= amount) { return true; }
    }
    return false;
  }

  function moveTo(actorId, stop) {
    mp.set(actorId, 'locationalData', {
      cellOrWorldDesc: stop.world,
      pos: [stop.pos[0], stop.pos[1], stop.pos[2]],
      rot: [0, 0, stop.rot]
    });
    var stuck = g.__thornswoodStuck;
    if (stuck && stuck.resetTrail) { stuck.resetTrail(actorId); }
  }

  function answer(line, from, went) {
    return { line: line, from: from, went: !!went };
  }

  // A displayed route grants no permission to move a now-frozen or dead rider.
  function riderCheck(actorId, profileId, expected) {
    var unavailable = { line: 'Your character is unavailable. Open the ride panel again.' };
    var ai, runtime;
    try {
      ai = mp.getNpcAIState(actorId);
      runtime = mp.getActorRuntimeIdentity(actorId);
    } catch (e) { return unavailable; }
    if (!Number.isSafeInteger(profileId) || profileId <= 0 || !ai || ai.isHuman !== true ||
        ai.profileId !== profileId || !Number.isSafeInteger(ai.lifeGeneration) || ai.lifeGeneration < 0 ||
        typeof runtime !== 'string' || !/^[1-9][0-9]{0,19}$/.test(runtime) ||
        runtime.length === 20 && runtime > '18446744073709551615') { return unavailable; }
    var identity = JSON.stringify([actorId, profileId, ai.lifeGeneration, runtime]);
    if (expected && identity !== expected) { return unavailable; }
    if (ai.isDead === true) { return { line: 'You are dead, so you cannot ride. Nothing was taken.' }; }
    if (ai.isDead !== false) { return unavailable; }
    var frozen = g.__thornswoodStaffState && g.__thornswoodStaffState.frozen;
    if (!frozen || typeof frozen !== 'object' || Array.isArray(frozen)) { return unavailable; }
    if (frozen[profileId]) {
      return { line: 'Staff have you frozen in place, so you cannot ride. Nothing was taken.' };
    }
    return { line: '', identity: identity };
  }

  // Authored water routes from Skyrim/Dragonborn exterior CELL water and
  // LAND heightfields (VHGT signed deltas, 128-unit samples). Heights are
  // in Skyrim units; route nodes are the centres of 128/256-unit water
  // tiles, with a surrounding tile of shallow/deep clearance (8/90 units).
  // The small and large boats use separate measured asset footprints.
  // Existing CFTO driver locations remain the boarding/arrival authority.
  var FERRY_ROUTES = {
    "coast:solitudelighthouse>coast:solitude": {"world":"3c:Skyrim.esm","deck":"small","points":[[-48576,126784,-14015],[-45504,125376,-14015],[-40768,120384,-14015],[-40768,119488,-14015],[-40896,118208,-14015],[-42560,114624,-14015],[-62528,94784,-14015],[-63424,94400,-14015]]},
    "coast:solitudelighthouse>coast:dragonbridge": {"world":"3c:Skyrim.esm","deck":"small","points":[[-48576,126784,-14015],[-45504,125376,-14015],[-40768,120384,-14015],[-40768,119488,-14015],[-40896,118208,-14015],[-42560,114624,-14015],[-45504,113472,-14015],[-64576,95296,-14015],[-72256,90816,-14015],[-75968,87872,-14015],[-76608,87488,-14015],[-82624,87488,-14015],[-83648,86720,-14015],[-89152,85440,-14015],[-92608,85312,-14015],[-94272,84288,-14015],[-96192,82624,-14015],[-98496,80576,-14015],[-98880,79680,-14015]]},
    "coast:solitudelighthouse>coast:dawnstar": {"world":"3c:Skyrim.esm","deck":"small","points":[[-48576,126784,-14015],[-47424,126400,-14015],[-11328,128320,-14015],[-10432,127680,-14015],[-4416,123712,-14015],[-3776,123712,-14015],[28992,119744,-14015],[29120,119360,-14015],[28608,112832,-14015],[28224,112320,-14015],[28224,111552,-14015],[28480,110144,-14015],[28992,108352,-14015],[29760,107328,-14015],[31296,105920,-14015]]},
    "coast:solitudelighthouse>coast:winterhold": {"world":"3c:Skyrim.esm","deck":"small","points":[[-48576,126784,-14015],[-47424,126400,-14015],[-10944,128320,-14015],[73408,126528,-14015],[92480,114752,-14015],[97216,113856,-14015],[99136,113728,-14015],[102080,113472,-14015]]},
    "coast:solitudelighthouse>coast:frostflowlighthouse": {"world":"3c:Skyrim.esm","deck":"small","points":[[-48576,126784,-14015],[-47424,126400,-14015],[-10944,128320,-14015],[28992,119744,-14015],[33472,118080,-14015],[37568,117440,-14015],[38336,117184,-14015],[42688,112960,-14015],[43968,112960,-14015],[44608,112576,-14015],[46528,112576,-14015],[48704,111680,-14015],[51648,109632,-14015],[52544,109120,-14015],[56512,103104,-14015]]},
    "coast:solitude>coast:dragonbridge": {"world":"3c:Skyrim.esm","deck":"small","points":[[-63424,94400,-14015],[-80064,85696,-14015],[-92608,85312,-14015],[-94272,84288,-14015],[-96192,82624,-14015],[-98496,80576,-14015],[-98880,79680,-14015]]},
    "coast:solitude>coast:dawnstar": {"world":"3c:Skyrim.esm","deck":"small","points":[[-63424,94400,-14015],[-47552,105664,-14015],[-43200,107584,-14015],[-41792,108480,-14015],[-19776,126016,-14015],[-13248,127680,-14015],[-12096,128320,-14015],[-11328,128320,-14015],[-10432,127680,-14015],[-4416,123712,-14015],[-3776,123712,-14015],[28992,119744,-14015],[29120,119360,-14015],[28608,112832,-14015],[28224,112320,-14015],[28224,111552,-14015],[28480,110144,-14015],[28992,108352,-14015],[29760,107328,-14015],[31296,105920,-14015]]},
    "coast:solitude>coast:winterhold": {"world":"3c:Skyrim.esm","deck":"small","points":[[-63424,94400,-14015],[-47552,105664,-14015],[-43200,107584,-14015],[-41792,108480,-14015],[-19776,126016,-14015],[-13248,127680,-14015],[-12096,128320,-14015],[73408,126528,-14015],[92480,114752,-14015],[97216,113856,-14015],[99136,113728,-14015],[102080,113472,-14015]]},
    "coast:solitude>coast:frostflowlighthouse": {"world":"3c:Skyrim.esm","deck":"small","points":[[-63424,94400,-14015],[-47552,105664,-14015],[-43200,107584,-14015],[-41792,108480,-14015],[-19776,126016,-14015],[-13248,127680,-14015],[-12096,128320,-14015],[4544,126784,-14015],[28992,119744,-14015],[33472,118080,-14015],[37568,117440,-14015],[38336,117184,-14015],[42688,112960,-14015],[43968,112960,-14015],[44608,112576,-14015],[46528,112576,-14015],[48704,111680,-14015],[51648,109632,-14015],[52544,109120,-14015],[56512,103104,-14015]]},
    "coast:dragonbridge>coast:dawnstar": {"world":"3c:Skyrim.esm","deck":"small","points":[[-98880,79680,-14015],[-97344,81728,-14015],[-94016,84544,-14015],[-92480,85312,-14015],[-82240,87488,-14015],[-71488,87488,-14015],[-69952,88768,-14015],[-68160,89792,-14015],[-64064,91712,-14015],[-63040,91968,-14015],[-51904,102592,-14015],[-50496,103104,-14015],[-49088,103360,-14015],[-45888,105280,-14015],[-43200,107584,-14015],[-41792,108480,-14015],[-19776,126016,-14015],[-13248,127680,-14015],[-12096,128320,-14015],[-11328,128320,-14015],[-10432,127680,-14015],[-4416,123712,-14015],[-3776,123712,-14015],[28992,119744,-14015],[29120,119360,-14015],[28608,112832,-14015],[28224,112320,-14015],[28224,111552,-14015],[28480,110144,-14015],[28992,108352,-14015],[29760,107328,-14015],[31296,105920,-14015]]},
    "coast:dragonbridge>coast:winterhold": {"world":"3c:Skyrim.esm","deck":"small","points":[[-98880,79680,-14015],[-97344,81728,-14015],[-94016,84544,-14015],[-92480,85312,-14015],[-82240,87488,-14015],[-71488,87488,-14015],[-69952,88768,-14015],[-68160,89792,-14015],[-64064,91712,-14015],[-63040,91968,-14015],[-51904,102592,-14015],[-50496,103104,-14015],[-49088,103360,-14015],[-45888,105280,-14015],[-43200,107584,-14015],[-41792,108480,-14015],[-19776,126016,-14015],[-13248,127680,-14015],[-12096,128320,-14015],[73408,126528,-14015],[92480,114752,-14015],[97216,113856,-14015],[99136,113728,-14015],[102080,113472,-14015]]},
    "coast:dragonbridge>coast:frostflowlighthouse": {"world":"3c:Skyrim.esm","deck":"small","points":[[-98880,79680,-14015],[-97344,81728,-14015],[-94016,84544,-14015],[-92480,85312,-14015],[-82240,87488,-14015],[-71488,87488,-14015],[-69952,88768,-14015],[-68160,89792,-14015],[-64064,91712,-14015],[-63040,91968,-14015],[-51904,102592,-14015],[-50496,103104,-14015],[-49088,103360,-14015],[-45888,105280,-14015],[-43200,107584,-14015],[-41792,108480,-14015],[-19776,126016,-14015],[-13248,127680,-14015],[-12096,128320,-14015],[4544,126784,-14015],[28992,119744,-14015],[33472,118080,-14015],[37568,117440,-14015],[38336,117184,-14015],[42688,112960,-14015],[43968,112960,-14015],[44608,112576,-14015],[46528,112576,-14015],[48704,111680,-14015],[51648,109632,-14015],[52544,109120,-14015],[56512,103104,-14015]]},
    "coast:dawnstar>coast:winterhold": {"world":"3c:Skyrim.esm","deck":"small","points":[[31296,105920,-14015],[29248,107968,-14015],[28864,108736,-14015],[28480,110528,-14015],[28224,111936,-14015],[28352,112832,-14015],[29376,115264,-14015],[32064,118080,-14015],[34624,118848,-14015],[52672,126784,-14015],[53568,126912,-14015],[86464,120640,-14015],[92480,114752,-14015],[97216,113856,-14015],[99136,113728,-14015],[102080,113472,-14015]]},
    "coast:dawnstar>coast:frostflowlighthouse": {"world":"3c:Skyrim.esm","deck":"small","points":[[31296,105920,-14015],[29248,107968,-14015],[28864,108736,-14015],[28480,110528,-14015],[28224,111936,-14015],[28352,112832,-14015],[29376,115264,-14015],[32064,118080,-14015],[32448,118208,-14015],[33344,118208,-14015],[37568,117440,-14015],[38336,117184,-14015],[42688,112960,-14015],[43968,112960,-14015],[44608,112576,-14015],[46528,112576,-14015],[48704,111680,-14015],[51648,109632,-14015],[52544,109120,-14015],[56512,103104,-14015]]},
    "coast:winterhold>coast:frostflowlighthouse": {"world":"3c:Skyrim.esm","deck":"small","points":[[102080,113472,-14015],[91712,114240,-14015],[71104,118336,-14015],[70592,118336,-14015],[65600,110784,-14015],[64448,108480,-14015],[63168,107840,-14015],[61632,106560,-14015],[57152,105792,-14015],[56896,105280,-14015],[56512,103104,-14015]]},
    "maiden:windhelm>maiden:windhelm:sea": {"world":"3c:Skyrim.esm","deck":"small","points":[[141248,34112,-14015],[143936,37184,-14015],[144064,38208,-14015]]},
    "honrich:riften>honrich:heartwoodmill": {"world":"3c:Skyrim.esm","deck":"small","points":[[167232,-96448,10609],[157248,-92480,10609],[154560,-92608,10609],[146752,-96320,10609],[137536,-96832,10609],[134592,-95808,10609]]},
    "honrich:riften>honrich:honeyside": {"world":"3c:Skyrim.esm","deck":"small","points":[[167232,-96448,10609],[171200,-93248,10609]]},
    "honrich:heartwoodmill>honrich:honeyside": {"world":"3c:Skyrim.esm","deck":"small","points":[[134592,-95808,10609],[138048,-96832,10609],[147520,-96320,10609],[152128,-94400,10609],[154304,-93376,10609],[156352,-92480,10609],[162880,-92864,10609],[163264,-93120,10609],[168256,-93504,10609],[171200,-93248,10609]]},
    "ilinalta:brittleshinpass>ilinalta:guardianstones": {"world":"3c:Skyrim.esm","deck":"small","points":[[-19392,-53952,585],[-19136,-56000,585],[-18368,-56640,585],[-11200,-58048,585],[-5952,-58432,585],[-3648,-59072,585],[-3136,-59328,585],[-448,-59968,585]]},
    "ilinalta:brittleshinpass>ilinalta:halfmoonmill": {"world":"3c:Skyrim.esm","deck":"small","points":[[-19392,-53952,585],[-29120,-54208,585],[-34240,-54592,585],[-40512,-56256,585],[-41152,-56896,585],[-41152,-57024,585]]},
    "ilinalta:brittleshinpass>ilinalta:ilinaltasdeep": {"world":"3c:Skyrim.esm","deck":"small","points":[[-19392,-53952,585],[-27584,-54208,585],[-31552,-49344,585],[-31552,-48960,585]]},
    "ilinalta:guardianstones>ilinalta:halfmoonmill": {"world":"3c:Skyrim.esm","deck":"small","points":[[-448,-59968,585],[-4288,-59072,585],[-4928,-58688,585],[-6464,-58432,585],[-37056,-57920,585],[-38208,-56896,585],[-39232,-56384,585],[-40128,-56256,585],[-40512,-56256,585],[-41152,-56896,585],[-41152,-57024,585]]},
    "ilinalta:guardianstones>ilinalta:ilinaltasdeep": {"world":"3c:Skyrim.esm","deck":"small","points":[[-448,-59968,585],[-4288,-59072,585],[-4928,-58688,585],[-6464,-58432,585],[-11712,-58048,585],[-18496,-56640,585],[-26944,-54208,585],[-27584,-54208,585],[-31552,-49344,585],[-31552,-48960,585]]},
    "ilinalta:halfmoonmill>ilinalta:ilinaltasdeep": {"world":"3c:Skyrim.esm","deck":"small","points":[[-41152,-57024,585],[-40128,-55744,585],[-31552,-48960,585]]},
    "solstheim:ravenrock>solstheim:telmithryn": {"world":"800:Dragonborn.esm","deck":"large","points":[[28288,34432,151],[27264,31104,151],[27264,28288,151],[29056,23680,151],[33408,14720,151],[35456,10368,151],[38784,10368,151],[64128,16000,151],[71808,19584,151]]},
    "solstheim:ravenrock>solstheim:skaalvillage": {"world":"800:Dragonborn.esm","deck":"large","points":[[28288,34432,151],[27264,31104,151],[27264,28288,151],[29056,23680,151],[33408,14720,151],[35456,10368,151],[37504,10368,151],[43904,11648,151],[46208,11904,151],[57728,16256,151],[65152,18048,151],[75648,18560,151],[77696,18816,151],[80256,20352,151],[81024,21376,151],[81280,23168,151],[81792,41088,151],[84096,43648,151],[84352,44928,151],[85120,47232,151],[87680,51584,151],[87424,56192,151],[81024,70784,151],[80768,70784,151]]},
    "solstheim:ravenrock>solstheim:bujoldsretreat": {"world":"800:Dragonborn.esm","deck":"large","points":[[28288,34432,151],[27264,31104,151],[27264,28288,151],[29056,23680,151],[33408,14720,151],[35456,10368,151],[37504,10368,151],[43904,11648,151],[46208,11904,151],[57728,16256,151],[65152,18048,151],[75648,18560,151],[77696,18816,151],[80256,20352,151],[81024,21376,151],[81280,23168,151],[81792,41088,151],[84096,43648,151],[84352,44928,151],[85120,47232,151],[87680,51584,151],[87680,53888,151],[83328,59008,151]]},
    "solstheim:ravenrock>solstheim:northshorelanding": {"world":"800:Dragonborn.esm","deck":"large","points":[[28288,34432,151],[27264,31104,151],[25984,25728,151],[25216,25216,151],[24192,25216,151],[22144,26496,151],[19584,28288,151],[18816,30848,151],[15232,60800,151],[14976,63616,151],[15488,85888,151],[18816,92032,151],[20608,92288,151]]},
    "solstheim:telmithryn>solstheim:skaalvillage": {"world":"800:Dragonborn.esm","deck":"large","points":[[71808,19584,151],[72064,18560,151],[75648,18560,151],[77696,18816,151],[80256,20352,151],[81024,21376,151],[81280,23168,151],[87424,38016,151],[87680,55680,151],[81024,70784,151],[80768,70784,151]]},
    "solstheim:telmithryn>solstheim:bujoldsretreat": {"world":"800:Dragonborn.esm","deck":"large","points":[[71808,19584,151],[72064,18560,151],[75648,18560,151],[77696,18816,151],[80256,20352,151],[81024,21376,151],[81280,23168,151],[87424,38016,151],[87680,53888,151],[83328,59008,151]]},
    "solstheim:telmithryn>solstheim:northshorelanding": {"world":"800:Dragonborn.esm","deck":"large","points":[[71808,19584,151],[63360,17792,151],[56960,16000,151],[45696,11904,151],[36736,10368,151],[35456,10368,151],[24960,21888,151],[19584,28544,151],[18816,30848,151],[18048,40064,151],[15488,58496,151],[14976,63360,151],[15488,85888,151],[18816,92032,151],[20608,92288,151]]},
    "solstheim:skaalvillage>solstheim:bujoldsretreat": {"world":"800:Dragonborn.esm","deck":"large","points":[[80768,70784,151],[81280,70272,151],[81792,65152,151],[83584,61824,151],[83584,59520,151],[83328,59008,151]]},
    "solstheim:skaalvillage>solstheim:northshorelanding": {"world":"800:Dragonborn.esm","deck":"large","points":[[80768,70784,151],[80000,87680,151],[79488,88960,151],[77952,90496,151],[70272,94592,151],[67200,95872,151],[28800,96128,151],[25216,95616,151],[20864,92800,151],[20608,92288,151]]},
    "maiden:ravenrock>maiden:ravenrock:sea": {"world":"800:Dragonborn.esm","deck":"large","points":[[29056,33152,151],[27264,31360,151],[27264,26752,151],[28800,24448,151],[29056,22912,151]]},
    "solstheim:bujoldsretreat>solstheim:northshorelanding": {"world":"800:Dragonborn.esm","deck":"large","points":[[83328,59008,151],[83584,61312,151],[83584,62080,151],[82048,70272,151],[80000,86912,151],[79744,88704,151],[77952,90496,151],[70272,94592,151],[67968,95616,151],[28800,96128,151],[25216,95616,151],[20864,92800,151],[20608,92288,151]]},
    "coast:solitudelighthouse>local": {"world":"3c:Skyrim.esm","deck":"small","points":[[-48576,126784,-14015],[-47424,126400,-14015],[-47040,126400,-14015],[-46272,126656,-14015],[-44608,126784,-14015]]},
    "coast:solitude>local": {"world":"3c:Skyrim.esm","deck":"small","points":[[-63424,94400,-14015],[-63424,98368,-14015]]},
    "coast:dragonbridge>local": {"world":"3c:Skyrim.esm","deck":"small","points":[[-98880,79680,-14015],[-97856,82624,-14015],[-96960,83136,-14015]]},
    "coast:morthal>local": {"world":"3c:Skyrim.esm","deck":"small","points":[[-37056,65856,-14015],[-36416,66880,-14015],[-36672,69184,-14015],[-37056,69184,-14015],[-38976,69312,-14015]]},
    "coast:dawnstar>local": {"world":"3c:Skyrim.esm","deck":"small","points":[[31296,105920,-14015],[29248,107968,-14015],[28096,108224,-14015]]},
    "coast:winterhold>local": {"world":"3c:Skyrim.esm","deck":"small","points":[[102080,113472,-14015],[98112,113472,-14015]]},
    "coast:windhelm>local": {"world":"3c:Skyrim.esm","deck":"small","points":[[140224,33984,-14015],[143680,35904,-14015]]},
    "maiden:windhelm>local": {"world":"3c:Skyrim.esm","deck":"small","points":[[141248,34112,-14015],[144704,36032,-14015]]},
    "coast:frostflowlighthouse>local": {"world":"3c:Skyrim.esm","deck":"small","points":[[56512,103104,-14015],[56512,107072,-14015]]},
    "honrich:riften>local": {"world":"3c:Skyrim.esm","deck":"small","points":[[167232,-96448,10609],[167232,-100416,10609]]},
    "honrich:heartwoodmill>local": {"world":"3c:Skyrim.esm","deck":"small","points":[[134592,-95808,10609],[134720,-95680,10609],[134592,-91840,10609]]},
    "honrich:ivarstead>local": {"world":"3c:Skyrim.esm","deck":"small","points":[[77504,-68672,10609],[80960,-66752,10609]]},
    "honrich:honeyside>local": {"world":"3c:Skyrim.esm","deck":"small","points":[[171200,-93248,10609],[171200,-97216,10609]]},
    "ilinalta:brittleshinpass>local": {"world":"3c:Skyrim.esm","deck":"small","points":[[-19392,-53952,585],[-19392,-57920,585]]},
    "ilinalta:guardianstones>local": {"world":"3c:Skyrim.esm","deck":"small","points":[[-448,-59968,585],[-4416,-59968,585]]},
    "ilinalta:halfmoonmill>local": {"world":"3c:Skyrim.esm","deck":"small","points":[[-41152,-57024,585],[-41152,-53056,585]]},
    "ilinalta:ilinaltasdeep>local": {"world":"3c:Skyrim.esm","deck":"small","points":[[-31552,-48960,585],[-31552,-52928,585]]},
    "solstheim:ravenrock>local": {"world":"800:Dragonborn.esm","deck":"small","points":[[28352,34624,241],[26432,31168,241]]},
    "solstheim:telmithryn>local": {"world":"800:Dragonborn.esm","deck":"small","points":[[72000,20160,241],[72000,16192,241]]},
    "solstheim:skaalvillage>local": {"world":"800:Dragonborn.esm","deck":"small","points":[[79936,70848,241],[80064,71488,241],[80192,71872,241],[79936,74816,241]]},
    "maiden:ravenrock>local": {"world":"800:Dragonborn.esm","deck":"small","points":[[28992,33088,241],[27712,31168,241],[27072,29632,241]]},
    "solstheim:bujoldsretreat>local": {"world":"800:Dragonborn.esm","deck":"small","points":[[82624,59072,241],[86592,59072,241]]},
    "solstheim:northshorelanding>local": {"world":"800:Dragonborn.esm","deck":"small","points":[[21056,91968,241],[21056,95936,241]]}
  };
  var FERRY_DECKS = {
    small:{base:'50368:Skyrim.esm',capacity:4,min:[-72,-260,8],max:[72,260,180],board:[[-35,-120,56],[35,-40,56],[-35,40,56],[35,120,56]]},
    large:{base:'97ed4:Skyrim.esm',capacity:12,min:[-245,-780,135],max:[245,780,400],board:[[-100,-300,164],[100,-300,164],[-100,-200,164],[100,-200,164],[-100,-100,164],[100,-100,164],[-100,100,164],[100,100,164],[-100,200,164],[100,200,164],[-100,300,164],[100,300,164]]}
  };

  function routeLeg(from, to) {
    var direct=FERRY_ROUTES[from+'>'+to];
    if(direct)return direct;
    var back=FERRY_ROUTES[to+'>'+from];
    return back?{world:back.world,deck:back.deck,points:back.points.slice().reverse()}:null;
  }
  function ferryPlan(from,to) {
    if(!from||!to||from.line!==to.line||from.line==='carriage')return null;
    var direct=routeLeg(from.key,to.key);
    if(direct)return [{route:direct,share:1}];
    // Separate engine worldspaces cannot share one exterior reference.
    // Sail away from both docks with a ship interior during the crossing.
    if(from.line==='maiden'){
      var departure=routeLeg(from.key,from.key+':sea'),arrival=routeLeg(to.key+':sea',to.key);
      if(departure&&arrival)return [{route:departure,share:.25},{route:null,share:.75},{route:arrival,share:1}];
    }
    // CFTO connects a few settlements across disconnected waters. Sail on
    // both measured stretches with a cabin between; never sail over land.
    var local=routeLeg(from.key,'local'),end=routeLeg('local',to.key);
    if(local&&end)return [{route:local,share:.25},{route:null,share:.75},{route:end,share:1}];
    return null;
  }
  function ferryPose(route,fraction) {
    var points=route.points,lengths=[],length=0;
    for(var i=1;i<points.length;i++){ var d=apart(points[i],points[i-1]);lengths.push(d);length+=d; }
    var remaining=length*Math.max(0,Math.min(1,fraction));
    for(var i=0;i<lengths.length;i++){
      if(remaining<=lengths[i]||i===lengths.length-1){
        var a=points[i],b=points[i+1],t=Math.min(1,remaining/lengths[i]);
        return {pos:a.map((v,j)=>v+(b[j]-v)*t),yaw:(Math.atan2(b[0]-a[0],b[1]-a[1])*180/Math.PI+360)%360};
      }
      remaining-=lengths[i];
    }
    return null;
  }
  function routeDistance(route,position) {
    var best=Infinity;
    for(var i=1;i<route.points.length;i++){
      var a=route.points[i-1],b=route.points[i],d=b.map((v,j)=>v-a[j]);
      var sum=d.reduce((n,v,j)=>n+v*v,0);
      var t=Math.max(0,Math.min(1,d.reduce((n,v,j)=>n+v*(position[j]-a[j]),0)/sum));
      best=Math.min(best,apart(position,a.map((v,j)=>v+t*d[j])));
    }
    return best;
  }
  function ferrySeat(pose,deck,slot) {
    var r=pose.yaw*Math.PI/180,local=deck.board[slot%deck.capacity];
    return [pose.pos[0]+local[0]*Math.cos(r)+local[1]*Math.sin(r),pose.pos[1]-local[0]*Math.sin(r)+local[1]*Math.cos(r),pose.pos[2]+local[2]];
  }
  function exteriorReady(plan) {
    if(!plan||!['canPlaceFerryDeck','placeFerryDeck','carryFerryPassengers','retireFerryDeck'].every(k=>k in mp&&typeof mp[k]==='function'))return false;
    return plan.every(function(leg){
      if(!leg.route)return true;
      if(!Array.isArray(leg.route.points)||leg.route.points.length<2||leg.route.points.some((p,i)=>i&&apart(p,leg.route.points[i-1])<1))return false;
      var base=mp.getIdFromDesc(FERRY_DECKS[leg.route.deck].base);
      return !!(base&&mp.canPlaceFerryDeck(base));
    });
  }
  function deckMarker(trip,index) {
    var marker=trip.deckMarker;
    return marker.slice(0,-2)+('0'+index.toString(16)).slice(-2);
  }
  var liveDecks = g.__thornswoodLiveFerryDecks || (g.__thornswoodLiveFerryDecks = new Map());
  function retireVoyage(marker) {
    var active=liveDecks.get(marker);
    if(!active)return;
    mp.retireFerryDeck(active.deckId,deckMarker(active.trip,active.index));
    liveDecks.delete(marker);
  }
  function ensureDeck(trip,leg,index,pose) {
    var marker=trip.deckMarker,active=liveDecks.get(marker);
    if(active&&active.index!==index){retireVoyage(marker);active=null;}
    if(active){var old=placeOf(active.deckId);if(!old||apart(old.pos,pose.pos)>1024){retireVoyage(marker);active=null;}}
    if(active)return active;
    // Restart recovery discards any stale persisted deck in this same
    // ticket family before recreating a vessel at its authoritative pose.
    if(typeof mp.cleanupFerryDecks==='function')mp.cleanupFerryDecks(marker.slice(0,-2));
    var route=leg.route,deck=FERRY_DECKS[route.deck];
    var id=mp.placeFerryDeck(mp.getIdFromDesc(deck.base),deckMarker(trip,index),route.world,pose.pos,pose.yaw);
    if(!id)throw Error('ferry deck placement failed');
    mp.set(id,'isDisabled',false);
    active={trip:trip,index:index,deckId:id,riders:new Map()};liveDecks.set(marker,active);return active;
  }
  function finishExterior(person,note) {
    if(g.__thornswoodProperty.finishRideJourney(person.pid,person.trip)){
      if(!note){try{mp.set(person.id,'thornswoodLastRide',person.from.key);}catch(e){plog('could not remember last ferry:',e);}}
      show(person.id,{open:false,voyageEnded:true,note:note||''});
    }
  }
  function tickExteriorGroups(groups) {
    var keep=new Set();
    groups.forEach(function(people,marker){
      try {
        var first=people[0],trip=first.trip,from=first.from,to=first.to,plan=ferryPlan(from,to),now=Date.now();
        if(!exteriorReady(plan)){
          people.forEach(function(p){if(!p.trip.deckBoarded&&!p.atDeparture&&!p.atDestination){finishExterior(p,'You left the ferry departure.');return;}if(p.due<=0){if(!p.atDestination)moveTo(p.id,to);finishExterior(p);}else if(p.cabin&&!inCabin(p.where,p.cabin))moveTo(p.id,p.cabin);});
          return;
        }
        var fraction=Math.max(0,Math.min(1,(now-trip.at)/trip.durationMs));
        if(fraction>=1){
          people.forEach(function(p){
            if(!p.trip.deckBoarded&&!p.atDeparture&&!p.atDestination){finishExterior(p,'You left the ferry departure.');return;}
            if(!p.atDestination)moveTo(p.id,to);finishExterior(p);
          });return;
        }
        var index=plan.findIndex(leg=>fraction<=leg.share),leg=plan[index],previous=index?plan[index-1].share:0;
        var ready=people.filter(function(p){
          if(p.trip.deckBoarded||p.atDeparture)return true;
          finishExterior(p,'You left the ferry departure.');return false;
        });
        if(!ready.length)return;
        if(!leg.route){
          ready.forEach(function(p){if(!p.cabin)throw Error('ferry cabin unavailable');if(!inCabin(p.where,p.cabin))moveTo(p.id,p.cabin);});return;
        }
        var deck=FERRY_DECKS[leg.route.deck],pose=ferryPose(leg.route,(fraction-previous)/(leg.share-previous));
        if(!pose)return;
        var active=ensureDeck(trip,leg,index,pose),carried=[],board=[];
        keep.add(marker);
        ready.forEach(function(p){
          var runtime=mp.getActorRuntimeIdentity(p.id),known=active.riders.get(p.pid);
          if(known===runtime){carried.push({actorId:p.id,runtimeIdentity:runtime});return;}
          if(p.trip.deckBoarded&&!p.atDeparture&&!inCabin(p.where,p.cabin)){
            var oldDistance=p.where?Math.min.apply(null,plan.filter(l=>l.route&&l.route.world===p.where.cell).map(l=>routeDistance(l.route,p.where.pos))):Infinity;
            if(oldDistance>4096){finishExterior(p,'You left the ferry.');return;}
          }
          if(!p.trip.deckBoarded&&typeof g.__thornswoodProperty.boardRideJourney==='function'&&!g.__thornswoodProperty.boardRideJourney(p.pid,p.trip))return;
          board.push({person:p,runtime:runtime});
        });
        // Exactly one boat movement per sailing, all ticketed riders already
        // aboard passed to the native carrier together.
        var moved=mp.carryFerryPassengers(active.deckId,deckMarker(trip,index),pose.pos,pose.yaw,deck.min,deck.max,carried);
        ready.forEach(function(p){
          if(active.riders.has(p.pid)&&carried.some(c=>c.actorId===p.id)&&moved.indexOf(p.id)<0){active.riders.delete(p.pid);finishExterior(p,'You left the ferry.');}
        });
        board.forEach(function(entry){
          var p=entry.person,slot=Number.isInteger(p.trip.deckSlot)?p.trip.deckSlot:0;
          moveTo(p.id,{world:leg.route.world,pos:ferrySeat(pose,deck,slot),rot:pose.yaw});active.riders.set(p.pid,entry.runtime);
        });
        active.riders.forEach(function(_,pid){if(!ready.some(p=>p.pid===pid))active.riders.delete(pid);});
        if(!active.riders.size&&!board.length)keep.delete(marker);
      }catch(e){plog('ferry sailing could not advance:',e);}
    });
    liveDecks.forEach(function(_,marker){if(!keep.has(marker)){try{retireVoyage(marker);}catch(e){plog('ferry deck cleanup:',e);}}});
  }
  try{mp.makeProperty('thornswoodFerryDeckMarker',{isVisibleByOwner:false,isVisibleByNeighbors:false,updateOwner:'',updateNeighbor:''});}
  catch(e){plog('ferry deck identity property:',e);}

  /** A ride, and the move when it goes: the line to say back, the stop it was asked at, and whether it went. */
  var FERRY_CABINS = {coast:'29000:Thornswood-Content.esp',honrich:'29001:Thornswood-Content.esp',
    ilinalta:'29002:Thornswood-Content.esp',solstheim:'29003:Thornswood-Content.esp',maiden:'29004:Thornswood-Content.esp'};
  function cabinFor(from) {
    var desc=FERRY_CABINS[from.line];
    if(!desc)return null;
    try {
      if(!('lookupEspmRecordById' in mp))return null;
      var id=mp.getIdFromDesc(desc), found=id&&mp.lookupEspmRecordById(id);
      return found&&found.record&&found.record.type==='CELL'?{world:desc,pos:[0,0,6],rot:0}:null;
    }catch(e){plog('ferry cabin could not be checked:',e);return null;}
  }
  function inCabin(where, cabin) {return !!(where&&cabin&&String(where.cell).toLowerCase()===cabin.world.toLowerCase());}
  function ride(actorId, profileId, wanted) {
    var property = g.__thornswoodProperty;
    if (property && property.rideJourney && property.rideJourney(profileId)) return answer('You already have a journey in progress.', null);
    var from = stopHere(actorId);
    if (!from) { return answer('Walk up to a carriage or ferry driver first.', null); }
    if (!wanted) { return answer(stopped(from) ? 'This driver is stopped by staff.' : '', from); }
    var to = pick(destinations(from), wanted);
    if (!to) { return answer('No ride to ' + wanted + ' from here.', from); }
    var price = fare(from, to);
    // Never 0 or less: destinations() offers only rides with a fare, and an
    // amount below 1 is no fare at all.
    if (!(price > 0)) { return answer('No ride to ' + wanted + ' from here.', from); }
    var prop = g.__thornswoodProperty;
    if (!prop || typeof prop.payFare !== 'function') {
      plog('a ride was asked for and the hold ledger is not loaded');
      return answer('The hold\'s ledger is not running on this server, so nobody rides. Tell staff with /helpme.', from);
    }
    var rider = riderCheck(actorId, profileId);
    if (rider.line) { return answer(rider.line, from); }
    // A pack that is short keeps all of it and stays where it is.
    if (!canPay(actorId, price)) {
      return answer('The ride to ' + to.name + ' is ' + price + ' gold and you do not have it. Nothing was taken.', from);
    }
    var current = riderCheck(actorId, profileId, rider.identity);
    if (current.line) { return answer(current.line, from); }
    // A ferry starts on durable fare settlement. The server owns its
    // crossing clock and arrival; reconnecting resumes the same journey.
    if (typeof prop.rideJourney === 'function') {
      var ferry=RIDE_LINES[from.line].kind==='ferry', cabin=ferry?cabinFor(from):null;
      var plan=ferry?ferryPlan(from,to):null;
      var deckMarker=ferry&&exteriorReady(plan)?require('crypto').randomUUID().slice(0,-2)+'00':null;
      var deckCapacity=deckMarker?Math.min.apply(null,plan.filter(l=>l.route).map(l=>FERRY_DECKS[l.route.deck].capacity)):null;
      if(ferry&&('lookupEspmRecordById' in mp)&&!cabin)return answer('The passenger cabin is unavailable. Nothing was taken.',from);
      var ticket = prop.payFare(actorId,from.hold,price,from.name+' to '+to.name+' by '+(ferry?'ferry':'carriage'),rideRules.shares[fareKind(from,to)] || [33,33,34],to.hold,
        { from:from.key,to:to.key,board:placeOf(actorId),kind:ferry?'ferry':'carriage',cabin:cabin?cabin.world:null,deckMarker:deckMarker,deckCapacity:deckCapacity,durationMs:ferry?ferryMinutes(from,to)*60000:departureWait() },
        { key: from.key, driver: from.driver, route: from.name + ' to ' + to.name });
      if (!ticket || ticket.why) return answer((ticket && ticket.why) || 'The fare could not be taken.',from);
      delete pressedBy[actorId];
      return answer('Your fare is being recorded. Travel begins when it is saved.',from,true);
    }
    /*
      THE MOVE, THEN THE FARE, so a move the server could not make costs
      nothing and no coin ever has to go back into a pack. The fare comes
      out through the property block's packFirst (#5908): the pack and its
      debit marker are written together, and the gold goes into the hold's
      box only once the pack is saved without it, so a server that stops
      in between never leaves it in both. A fare that is refused (the pack
      is still being saved, or is busy) is no ride: they go back to the stop
      they left.
    */
    try {
      moveTo(actorId, to);
    } catch (e) {
      plog('profile', profileId, 'could not be moved from', from.key, 'to', to.key + ':', e);
      return answer('The ride did not go, and nothing was taken. Tell staff with /helpme.', from);
    }
    var what = RIDE_LINES[from.line].what;
    var paid = prop.payFare(actorId, from.hold, price, from.name + ' to ' + to.name + ' by ' + what +
                            ', profile ' + profileId, rideRules.shares[fareKind(from,to)] || [33,33,34], to.hold, undefined,
                            { key: from.key, driver: from.driver, route: from.name + ' to ' + to.name });
    if (!paid || paid.why) {
      try { moveTo(actorId, from); } catch (e2) {
        plog('profile', profileId, 'could not be put back at', from.key + ':', e2);
      }
      plog('profile', profileId, 'rode from', from.key, 'to', to.key,
           'and the fare could not be taken, so they were put back');
      return answer(((paid && paid.why) || 'The fare could not be taken.') + ' The ride did not go.', from);
    }
    delete pressedBy[actorId];
    try { mp.set(actorId,'thornswoodLastRide',from.key); } catch (e) { plog('could not remember last ride:',e); }
    plog('profile', profileId, 'rode', what, 'from', from.name, 'to', to.name, 'for', price,
         'gold, into', from.hold + '\'s drop box once the pack is saved');
    return answer('You pay the ' + price + ' gold fare and ride to ' + to.name + '.', from, true);
  }

  /*
    /ride e <id>          the front plugin, when somebody presses E on a
                          driver: his panel opens
    /ride <stop>          the panel's Ride button: pay and go
    /ride                 the panel of the driver you are at
    Nobody is told to type any of them (#1635).
  */
  // Engine activation and the legacy front command both converge here.
  // A single press can arrive by both routes, so only publish its view once.
  var driverOpened = {};
  function openDriver(actorId, driverId, base, refused, source) {
    var pressed = pressDriver(actorId, driverId, base);
    if (!pressed) return false;
    if (pressed.far) { refused('Walk up to ' + pressed.stop.driver + ' first.'); return true; }
    var now = Date.now(), before = driverOpened[actorId];
    if (before && before.driver === driverId && before.source !== source && now - before.at < 2500) {
      delete driverOpened[actorId];
      return true;
    }
    driverOpened[actorId] = {driver:driverId, at:now, source:source};
    show(actorId, panelView(pressed.stop, '', actorId));
    return true;
  }
  function activate(actorId, driverId, base, refused, source) {
    if (!stopByBase(base)) return false;
    var pid;
    try { pid = Number(mp.get(actorId, 'profileId')); } catch (e) { return false; }
    return pid > 0 && openDriver(actorId, driverId, base, refused, source || 'activation');
  }
  function command(parts, actorId, profileId, toProfile) {
    if (!actorId) {
      toProfile(profileId, 'You are not in the world yet.');
      return true;
    }
    var first = String((parts && parts[1]) || '').toLowerCase();
    if (control(parts,actorId,profileId,toProfile)) return true;
    if (first === 'e' && parts.length === 3 && /^[0-9a-f]+$/i.test(String(parts[2]))) {
      openDriver(actorId, parseInt(parts[2], 16) >>> 0, undefined, function(line) { toProfile(profileId, line); }, 'command');
      return true;
    }
    var done = ride(actorId, profileId, (parts || []).slice(1).join(' ').trim());
    if (done.line) { toProfile(profileId, done.line); }
    // A ride that went, or no driver here, closes the panel. A refusal is
    // drawn on it, and it stays up.
    show(actorId, done.went || !done.from ? { open: false } : panelView(done.from, done.line, actorId));
    return true;
  }

  // Only a saved ticket is used. Travel resumes after reconnect, and a
  // character who dies or is frozen during transit cannot be moved by it.
  var voyageShown = {};
  var ONLINE_LIST = 'onlinePlayers';
  // The tick runs every half second so a ferry deck moves smoothly, and it
  // looks at everybody online. A character's profile id never changes while
  // it is online, so it is read once when the character comes online, not on
  // every tick: reading it twice a second for everybody put the gamemode's
  // timers over their engine budget (test-server-tick-cost, #9456).
  var voyageProfile = new Map();
  function voyageProfileOf(id) {
    var pid=voyageProfile.get(id);
    if (pid===undefined) {
      pid=Number(mp.get(id,'profileId'));
      if (!Number.isFinite(pid)) return pid;
      voyageProfile.set(id,pid);
    }
    return pid;
  }
  function voyageTick() {
    var prop=g.__thornswoodProperty;
    if (!prop || !prop.rideJourney || !prop.finishRideJourney) return;
    var online=mp.get(0,ONLINE_LIST) || [], current = {}, groups=new Map();
    var here=new Set(online);
    voyageProfile.forEach(function(_,id){ if (!here.has(id)) voyageProfile.delete(id); });
    online.forEach(function(id){
      try {
        var pid=voyageProfileOf(id), trip=prop.rideJourney(pid);
        if (!trip) {
          if (voyageShown[id]) show(id,{open:false,voyageEnded:true});
          // Most connected characters are neither travelling nor in a cabin.
          // A cell lookup is enough to exclude them before reading position.
          var cell=mp.get(id,'worldOrCellDesc');
          var line=typeof cell==='string'&&Object.keys(FERRY_CABINS).find(k=>FERRY_CABINS[k].toLowerCase()===cell.toLowerCase());
          if(line&&placeOf(id,cell)&&!riderCheck(id,pid).line){
            var safe=RIDE_STOPS.find(stop=>stop.line===line&&stop.driver);
            if(safe){moveTo(id,safe);if(g.__thornswoodToProfile)g.__thornswoodToProfile(pid,'Your ferry journey ended. You have returned to a landing.');}
          }
          return;
        }
        var state=mp.getNpcAIState(id);
        if (!state || state.lifeGeneration!==trip.life || mp.getDescFromId(id)!==trip.desc) {
          prop.finishRideJourney(pid,trip); show(id,{open:false,voyageEnded:true}); return;
        }
        var from=stopByKey(trip.from),to=stopByKey(trip.to);
        if (!from || !to || !Number.isSafeInteger(trip.at) || !(trip.durationMs>0)) return;
        current[id]=trip.at;
        var where=placeOf(id);
        var cabin=trip.kind==='ferry'&&trip.cabin===FERRY_CABINS[from.line]?cabinFor(from):null;
        var aboard=inCabin(where,cabin);
        var atDestination=where && where.cell===to.world && apart(where.pos,to.pos)<=1;
        var atDeparture=where && where.cell===(trip.board ? trip.board.cell : from.world) &&
          apart(where.pos,trip.board ? trip.board.pos : from.pos)<=RIDE_REACH*2;
        var due=trip.at+trip.durationMs-Date.now();
        var rider=riderCheck(id,pid);
        if (rider.line) {
          if (state.isDead) {if(prop.finishRideJourney(pid,trip))show(id,{open:false,voyageEnded:true});}
          return;
        }
        if(trip.kind==='ferry'&&typeof trip.deckMarker==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(trip.deckMarker)){
          var group=groups.get(trip.deckMarker)||[];
          if(group.length&&(group[0].trip.at!==trip.at||group[0].from.key!==from.key||group[0].to.key!==to.key))throw Error('ferry ticket marker reused on another sailing');
          group.push({id:id,pid:pid,trip:trip,from:from,to:to,cabin:cabin,where:where,atDeparture:atDeparture,atDestination:atDestination,due:due});groups.set(trip.deckMarker,group);
          if(due>0&&voyageShown[id]!==trip.at)show(id,{open:false,voyage:{to:to.name,dueMs:due,kind:trip.kind,totalMs:trip.durationMs}});
          return;
        }
        if(!aboard&&!atDestination&&!atDeparture){
          if(prop.finishRideJourney(pid,trip))show(id,{open:false,voyageEnded:true,note:'You left the departure point.'});
          return;
        }
        if(cabin&&atDeparture&&!atDestination&&due>0){
          moveTo(id,cabin);
        }else if(aboard&&due>0&&(Math.abs(where.pos[0])>252||Math.abs(where.pos[1])>380||where.pos[2]<-80||where.pos[2]>300)){
          moveTo(id,cabin);
        }
        if (due<=0) {
          var p=placeOf(id);
          if (!p || p.cell!==to.world || apart(p.pos,to.pos)>1) moveTo(id,to);
          if (prop.finishRideJourney(pid,trip)) {
            try { mp.set(id,'thornswoodLastRide',from.key); } catch (e) { plog('could not remember last ferry:',e); }
            show(id,{open:false,voyageEnded:true}); delete current[id];
          }
          return;
        }
        if (voyageShown[id]!==trip.at) show(id,{open:false,voyage:{to:to.name,dueMs:due,kind:trip.kind,totalMs:trip.durationMs}});
      } catch(e) { plog('ferry crossing could not advance:',e); }
    });
    tickExteriorGroups(groups);
    voyageShown=current;
  }
  var nextVoyageDiscovery = 0;
  function voyageHeartbeat() {
    var now = Date.now();
    // The half-second carrier is only necessary for a moving exterior deck.
    // Discover passengers and recover abandoned cabins at the established
    // one-second interval while no sailing is active.
    if (!liveDecks.size && now < nextVoyageDiscovery) return;
    nextVoyageDiscovery = now + 1000;
    voyageTick();
  }
  if (typeof setInterval==='function') {
    if (g.__thornswoodVoyages) clearInterval(g.__thornswoodVoyages);
    g.__thornswoodVoyages=setInterval(voyageHeartbeat,500);
  }

  g.__thornswoodCarriages = {
    fareRuleRows:fareRuleRows,setFareRule:setFareRule,holdFares:holdFares,setHoldFares:setHoldFares,
    STOPS: RIDE_STOPS, LINES: RIDE_LINES, REACH: RIDE_REACH, SOLSTHEIM: SOLSTHEIM,
    FARE_FERRY: FARE_FERRY, FARE_CARRIAGE_IN_HOLD: FARE_CARRIAGE_IN_HOLD, FARE_CARRIAGE: FARE_CARRIAGE,
    FARE_CROSSING: FARE_CROSSING, PANEL_PROPERTY: PANEL_PROPERTY, DRIVER_SEATS: DRIVER_SEATS,
    stopByKey: stopByKey, stopByBase: stopByBase, fare: fare, destinations: destinations,
    ferryPlan:ferryPlan,ferryPose:ferryPose,stopHere: stopHere, pressDriver: pressDriver, activate: activate, panelView: panelView, ride: ride, command: command, voyageTick:voyageTick
  };
  plog('ready,', RIDE_STOPS.length, 'stops on', Object.keys(RIDE_LINES).length, 'lines');
})();
// ==== end thornswood carriages ====

