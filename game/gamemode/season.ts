// ==== thornswood season ====
/*
  THE SEASON AND THE SKY.

  docs/systems/temperature.md and docs/systems/classes/farmer.md.
  Four seasons, 7 real days each, one for the whole province. The first
  time this server counts one, that moment is spring. The count is kept
  in private/season.json so a restart does not start spring over. When
  staff pick a season on Time and weather, the new count runs from that
  moment on, and the time before it keeps the season it had: the count
  in force until then is kept with the moment it stopped (earlier), so a
  crop's growth and a chest's winter days are never read again against
  the new count (#10646).

  A season shifts an outdoor target. Indoors ignores it. Spring 0,
  summer 4 warmer, autumn 2 colder, winter 6 colder. That shift is
  applied before clothing, fire and the sky.

  The sky is one roll per climate, shared by everybody standing in it.
  It lasts 20 to 60 real minutes, a whole number of minutes, each length
  as likely as the others. Then it rolls again. The next sky is not
  announced.

  Clear, cloudy, rain and snow can all come up in every season. Winter
  changes the odds. It does not lock the sky to snow. The chances are
  the table on the temperature page, out of 100. A snowy climate moves
  10 from clear onto snow. Clear does not go under 10. If it would, the
  rest comes off rain. A mild climate moves 5 from snow onto clear, and
  snow may land on 0. Winterhold, the Pale, and the high mountains are
  the snowy climates. The high mountains are the squares of the map
  whose land is mostly above 6,000 units, the same cut the temperature
  page uses for height (#8984, below). Whiterun, the Rift
  and Falkreath are the mild climates. Every other climate uses the
  table as it is written.

  The records are Cathedral Weathers, the ones already in weather.json.
  Nothing here follows the game's months, and nothing here bans rain
  in winter.

  The season and the roll are the province's: Tamriel's map and
  Solstheim (#4319). A worldspace with coordinates of its own, which
  the wake code already knows (ownWorldOf, #1909), is not on that map:
  Blackreach, the Soul Cairn and the Boneyard, Sovngarde, Apocrypha,
  the Forgotten Vale, the arena's floors and the caves the game lays out
  as worldspaces. There the server forces no sky, so the game's own
  weather for that worldspace stays, the season does not shift the
  outdoor target, winter does not cool faster, and a chest there is not
  cold storage by its climate or its height (winter's every chest
  anywhere, Patrick's B of 26 Oct on the spoilage page, still holds).
  Until #4319 those got the roll of whichever hold capital their own
  numbers fell nearest on the mainland's map.

  Crops: spring and summer, every rank. Autumn, novice and advanced.
  An expert crop waits. Winter, no rank. The plot stays sown. The crop
  clock does not run, even on a warm day. A plot that waited finishes
  later from where the clock stopped. Time before the first season
  count is spring, so a crop already in the ground is not thrown back
  to the start.

  Yields and cooling (#3144). Patrick, 22 Oct, A: seasons are mild,
  yields up or down a quarter, winter cold a quarter faster. A crop
  brought in, a plant picked and a fish caught give a quarter more in
  summer and a quarter less in winter; spring and autumn give what the
  rank gives. The season is the one at the moment of the harvest. The
  share is a whole number out on average: 2 and a half is 2 or 3, half
  the time each, so a winter plant that gives 1 is bare a quarter of
  the time. Out under the sky in winter the meter cools a quarter
  faster; warming does not change, and a roof ignores it.
*/
(function () {
  var g = (typeof globalThis !== 'undefined') ? globalThis : this;
  var WEEK = 7 * 24 * 60 * 60 * 1000;
  var SEASONS = ['spring', 'summer', 'autumn', 'winter'];
  var SHIFT = { spring: 0, summer: 4, autumn: -2, winter: -6 };
  var YIELD = { spring: 1, summer: 1.25, autumn: 1, winter: 0.75 };
  var COOLING = { spring: 1, summer: 1, autumn: 1, winter: 1.25 };
  var TABLE = {
    spring: { clear: 30, cloudy: 30, rain: 35, snow: 5 },
    summer: { clear: 40, cloudy: 30, rain: 28, snow: 2 },
    autumn: { clear: 25, cloudy: 30, rain: 35, snow: 10 },
    winter: { clear: 20, cloudy: 35, rain: 25, snow: 20 }
  };
  var SNOWY = {
    WinterholdHoldLocation: true,
    PaleHoldLocation: true,
    mountains: true
  };
  var MILD = {
    WhiterunHoldLocation: true,
    RiftHoldLocation: true,
    FalkreathHoldLocation: true
  };
  var WEATHER_HOLDS = {WhiterunHoldLocation:'Whiterun',HaafingarHoldLocation:'Haafingar',RiftHoldLocation:'The Rift',ReachHoldLocation:'The Reach',EastmarchHoldLocation:'Eastmarch',FalkreathHoldLocation:'Falkreath',HjaalmarchHoldLocation:'Hjaalmarch',PaleHoldLocation:'The Pale',WinterholdHoldLocation:'Winterhold',DLC2SolstheimLocation:'Solstheim'};
  var HIGH = 6000;
  var SOLSTHEIM = '800:dragonborn.esm';
  // The climate of a worldspace with coordinates of its own (#4319): no
  // roll, no season. Never a key of SNOWY or MILD.
  var OWN_SKY = 'own sky';
  var SKY_PROPERTY = 'thornswoodSky';
  var pushed = {};

  function slog() {
    var a = ['[thornswood season]'];
    for (var i = 0; i < arguments.length; i++) { a.push(arguments[i]); }
    try { console.log(a.join(' ')); } catch (e) { }
  }

  function unit() {
    try {
      if (typeof g.__thornswoodSeasonUnit === 'function') {
        var u = Number(g.__thornswoodSeasonUnit());
        if (isFinite(u)) { return u < 0 ? 0 : (u >= 1 ? 0.999999 : u); }
      }
    } catch (e) { }
    return Math.random();
  }

  function seasonPath() {
    var fs = require('fs');
    var path = require('path');
    var priv = 'private';
    try {
      var cfg = JSON.parse(fs.readFileSync('server-settings.json', 'utf8'));
      if (cfg && cfg.privDir) { priv = String(cfg.privDir); }
    } catch (e) { }
    return path.join(priv, 'season.json');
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

    storeWrite(file, text, read) writes text to <file>.tmp and renames it
    over the file, so a stop partway leaves the old file whole. When read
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
    fs.writeFileSync(file + '.tmp', text);
    fs.renameSync(file + '.tmp', file);
  }
  // -- store: read and write (#4529), end --

  // The season file as it was read at this start (#4529).
  var seasonRead = storeRead(seasonPath(), 'season');

  function freshState(now) {
    return { epoch: now, earlier: [], rolls: {}, weatherRevision: 0, winterCold: -SHIFT.winter };
  }

  /* How many degrees winter takes off outdoors. Staff set it on Time and weather. */
  function validCold(n) { return Number.isInteger(n) && n >= 0 && n <= 30; }

  function loadState() {
    var now = Date.now();
    var raw = seasonRead.doc;
    if (!raw || typeof raw !== 'object') { return freshState(now); }
    var epoch = Number(raw.epoch) || 0;
    if (epoch <= 0) { epoch = now; }
    var rolls = {};
    var src = (raw.rolls && typeof raw.rolls === 'object') ? raw.rolls : {};
    for (var k in src) {
      if (!Object.prototype.hasOwnProperty.call(src, k)) { continue; }
      if (k === '__proto__') { continue; }
      var row = src[k];
      if (!row || typeof row !== 'object') { continue; }
      var kind = String(row.kind || '');
      var desc = String(row.desc || '');
      var until = Number(row.until) || 0;
      // The id is this load order's for the desc, never one saved (#6245).
      var id = 0;
      try { id = (typeof idOf === 'function') ? (Number(idOf(desc)) || 0) : 0; } catch (eId) { id = 0; }
      if (!kind || !desc || until <= 0) { continue; }
      rolls[String(k)] = { kind: kind, desc: desc, id: id, until: until, forced: row.forced === true };
    }
    var earlier = (Array.isArray(raw.earlier) ? raw.earlier : []).filter(function (e) {
      return e && Number.isSafeInteger(e.until) && e.until > 0 && Number.isSafeInteger(e.epoch) && e.epoch > 0;
    }).map(function (e) { return { until: e.until, epoch: e.epoch }; })
      .sort(function (a, b) { return a.until - b.until; });
    return { epoch: epoch, earlier: earlier, rolls: rolls, weatherRevision: Number.isSafeInteger(raw.weatherRevision)&&raw.weatherRevision>=0?raw.weatherRevision:0,
      winterCold: validCold(raw.winterCold) ? raw.winterCold : -SHIFT.winter };
  }

  function saveState() {
    try {
      var rolls = {};
      for (var k in state.rolls) {
        if (!Object.prototype.hasOwnProperty.call(state.rolls, k)) { continue; }
        if (k === '__proto__') { continue; }
        var row = state.rolls[k];
        rolls[k] = { kind: row.kind, desc: row.desc, until: row.until, forced: row.forced === true };
      }
      storeWrite(seasonPath(), JSON.stringify({ epoch: state.epoch, earlier: state.earlier, rolls: rolls, weatherRevision: state.weatherRevision||0, winterCold: state.winterCold }), seasonRead);
      return true;
    } catch (e) { slog('could not write the season file:', e);return false; }
  }

  if (!g.__thornswoodSeasonState) { g.__thornswoodSeasonState = loadState(); }
  var state = g.__thornswoodSeasonState;
  // A state carried over a reload from before staff could set it.
  if (!validCold(state.winterCold)) { state.winterCold = -SHIFT.winter; }
  if (!Array.isArray(state.earlier)) { state.earlier = []; }
  // A new server writes its year at once. One whose file did not read keeps
  // it as it is until something rolls (#4529): storeWrite sets it aside then.
  if (!require('fs').existsSync(seasonPath())) { saveState(); }


  /* The count in force at t: an earlier one until the moment staff changed
     it, then the one after (#10646). */
  function epochAt(t) {
    for (var i = 0; i < state.earlier.length; i++) {
      if (t < state.earlier[i].until) { return state.earlier[i].epoch; }
    }
    return state.epoch;
  }
  /* When the count in force at t stops, or Infinity for the one now. */
  function countEndsAt(t) {
    for (var i = 0; i < state.earlier.length; i++) {
      if (t < state.earlier[i].until) { return state.earlier[i].until; }
    }
    return Infinity;
  }

  function seasonIndex(t) {
    var elapsed = t - epochAt(t);
    if (elapsed < 0) { return 0; }
    return Math.floor(elapsed / WEEK);
  }

  function seasonName(t) {
    if (t < epochAt(t)) { return 'spring'; }
    return SEASONS[seasonIndex(t) % 4];
  }

  function allows(rank, season) {
    if (season === 'winter') { return false; }
    if (season === 'autumn') { return rank === 'novice' || rank === 'advanced'; }
    return true;
  }

  function grownMs(from, to, rank) {
    from = Number(from) || 0;
    to = Number(to) || 0;
    if (to <= from) { return 0; }
    rank = String(rank || 'novice');
    var total = 0;
    var t = from;
    var guard = 0;
    while (t < to && guard < 80) {
      guard++;
      var name, next, epoch = epochAt(t), stops = countEndsAt(t);
      if (t < epoch) {
        name = 'spring';
        next = epoch;
      } else {
        var idx = Math.floor((t - epoch) / WEEK);
        name = SEASONS[idx % 4];
        next = epoch + (idx + 1) * WEEK;
      }
      if (stops < next) { next = stops; }
      var end = next < to ? next : to;
      if (end <= t) { t += 1; continue; }
      if (allows(rank, name)) { total += end - t; }
      t = end;
    }
    return total;
  }

  /*
    A harvest's count for the season (#3144). The quarter is kept on
    average: the whole part always, and one more as often as the part
    left over, so 3 in winter is 2 three times in four and 3 once.
  */
  function seasonYield(count, now) {
    count = Math.floor(Number(count) || 0);
    if (count <= 0) { return 0; }
    var exact = count * (YIELD[seasonName(now || Date.now())] || 1);
    var whole = Math.floor(exact);
    if (exact > whole && unit() < exact - whole) { whole++; }
    return whole;
  }

  // The words a harvest line adds, '' in a season that changes nothing.
  function yieldWord(now) {
    var season = seasonName(now || Date.now());
    var share = YIELD[season] || 1;
    if (share === 1) { return ''; }
    var name = season.charAt(0).toUpperCase() + season.slice(1);
    return share > 1 ? name + ' gives more.' : name + ' gives less.';
  }

  function copyOdds(season) {
    var src = TABLE[season] || TABLE.spring;
    return { clear: src.clear, cloudy: src.cloudy, rain: src.rain, snow: src.snow };
  }

  function adjusted(season, climate) {
    var o = copyOdds(season);
    if (SNOWY[climate]) {
      var want = 10;
      var fromClear = o.clear - 10;
      if (fromClear < 0) { fromClear = 0; }
      var takeClear = fromClear < want ? fromClear : want;
      var rest = want - takeClear;
      if (rest > o.rain) { rest = o.rain; }
      o.clear -= takeClear;
      o.rain -= rest;
      o.snow += takeClear + rest;
    } else if (MILD[climate]) {
      var take = o.snow < 5 ? o.snow : 5;
      o.snow -= take;
      o.clear += take;
    }
    return o;
  }

  function pickKind(odds, n) {
    var order = ['clear', 'cloudy', 'rain', 'snow'];
    var left = n;
    for (var i = 0; i < order.length; i++) {
      left -= odds[order[i]];
      if (left < 0) { return order[i]; }
    }
    return 'snow';
  }

  var skyPools = null;
  function pools() {
    if (skyPools) { return skyPools; }
    skyPools = { clear: [], cloudy: [], rain: [], snow: [] };
    var table = null;
    try {
      table = (typeof WEATHER !== 'undefined' && WEATHER && WEATHER.items) ? WEATHER.items : null;
    } catch (e) { table = null; }
    if (!table) { return skyPools; }
    for (var d in table) {
      if (!Object.prototype.hasOwnProperty.call(table, d)) { continue; }
      if (d.indexOf('Cathedral Weathers.esp') < 0) { continue; }
      var row = table[d];
      var k = Number(row && row.k) || 0;
      var kind = '';
      if (k & 8) { kind = 'snow'; }
      else if (k & 4) { kind = 'rain'; }
      else if (k & 2) { kind = 'cloudy'; }
      else if (k & 1) { kind = 'clear'; }
      if (kind) { skyPools[kind].push({ desc: d, k: k }); }
    }
    return skyPools;
  }

  /*
    WHAT STAFF CALL A SKY. A storm is a rain or a snow whose record has it (s in
    the table). Fog has no word of its own: Cathedral's one cloudy record and its
    one clear record are both fogs, so those are what cloudy and clear bring.
  */
  var SKIES = ['clear', 'cloudy', 'rain', 'snow', 'storm'];
  function stormy(desc) { return !!(WEATHER.items[desc] && WEATHER.items[desc].s); }
  function skyChoices(word, climate) {
    var kind = word !== 'storm' ? word : SNOWY[climate] ? 'snow' : 'rain';
    return (pools()[kind] || []).filter(function (r) { return stormy(r.desc) === (word === 'storm'); })
      .map(function (r) { return { desc: r.desc, kind: kind }; });
  }

  function weatherView(now) {
    return {revision:state.weatherRevision||0,rows:Object.keys(WEATHER_HOLDS).map(function(climate){
      var row=state.rolls[climate];if(!row||row.until<=now)row=null;
      return {climate:climate,name:WEATHER_HOLDS[climate],kind:row?stormy(row.desc)?'storm':row.kind:'',choices:SKIES.filter(function(word){return skyChoices(word,climate).length>0;}),until:row?row.until:0,forced:!!(row&&row.forced)};
    })};
  }
  function staffWeather(revision,climate,kind,minutes) {
    var previousRevision=state.weatherRevision||0;
    if(revision!==previousRevision||revision>=Number.MAX_SAFE_INTEGER||!Object.prototype.hasOwnProperty.call(WEATHER_HOLDS,climate))return false;
    var prior=state.rolls[climate];
    if(kind==='normal'){
      if(!prior||prior.forced!==true)return false;
      delete state.rolls[climate];
    }else{
      if(!SKIES.includes(kind)||!Number.isInteger(minutes)||minutes<1||minutes>1440)return false;
      var pool=skyChoices(kind,climate).filter(function(rec){try{return Number(idOf(rec.desc))>0;}catch(error){return false;}});
      if(!pool.length)return false;
      var rec=pool[Math.floor(unit()*pool.length)],id=Number(idOf(rec.desc));
      state.rolls[climate]={kind:rec.kind,desc:rec.desc,id:id,until:Date.now()+minutes*60000,forced:true};
    }
    state.weatherRevision=previousRevision+1;
    if(!saveState()){
      if(prior)state.rolls[climate]=prior;else delete state.rolls[climate];state.weatherRevision=previousRevision;return false;
    }
    return true;
  }

  function ensureRoll(climate, now) {
    climate = String(climate || 'open');
    now = now || Date.now();
    var row = Object.prototype.hasOwnProperty.call(state.rolls, climate) ? state.rolls[climate] : null;
    if (row && row.until > now && row.desc) { return row; }
    var season = seasonName(now);
    var odds = adjusted(season, climate);
    var kind = pickKind(odds, Math.floor(unit() * 100));
    var pool = pools()[kind] || [];
    if (!pool.length) { return row; }
    var rec = pool[Math.floor(unit() * pool.length)];
    var minutes = 20 + Math.floor(unit() * 41);
    var id = 0;
    try { id = (typeof idOf === 'function') ? idOf(rec.desc) : 0; } catch (e) { id = 0; }
    var next = {
      kind: kind,
      desc: rec.desc,
      id: id || 0,
      until: now + minutes * 60000,
      minutes: minutes
    };
    state.rolls[climate] = next;
    saveState();
    return next;
  }

  /*
    A WORLDSPACE WITH COORDINATES OF ITS OWN KEEPS ITS OWN SKY (#4319).
    The wake code's table (ownWorldOf, DATA.ownWorlds, #1909) says which
    worldspaces are not laid out in Tamriel's coordinates. Solstheim is
    one of them, and it keeps its own climate and the province's season,
    as it did. Every other one is OWN_SKY.
  */
  function ownSky(cell) {
    cell = String(cell || '');
    if (!cell || cell.toLowerCase() === SOLSTHEIM) { return false; }
    return typeof ownWorldOf === 'function' && ownWorldOf(cell) !== undefined;
  }

  /*
    ONE CLIMATE FOR EACH SQUARE OF THE MAP (#8984). Patrick, 20 Dec 2026,
    A on q-8984-climate-edges. Until then the climate was the person's own
    height, above HIGH for the high mountains, and otherwise the hold
    capital nearest the very point they stood on, both read again on every
    needs tick. On 16 Dec somebody walking a slope near Riften at 6,132 to
    6,283 units had the Rift's sky, the mountains' and the Rift's again
    forced on them in three seconds, and the line halfway between two
    capitals did the same.

    Now a square of the map, an exterior cell of 4,096 units a side, has
    one climate. It is the high mountains when most of its land is above
    HIGH: the CLIMATE_CELLS table, which scripts/dev/Build-ClimateCells.py
    reads out of the plugins' land, names those squares for Tamriel and for
    Solstheim. Any other square of Tamriel is the climate of the capital
    nearest the square's middle, and any other square of Solstheim is
    Solstheim's own. The walled cities lie in Tamriel's coordinates and read
    Tamriel's squares. So the climate changes only where somebody walks into
    a square of another climate, whatever their height or their step.
  */
  var CLIMATE_CELLS = table('CLIMATE_CELLS');
  var TAMRIEL = '3c:Skyrim.esm';
  var SQUARE = 4096;
  var mountain = {};
  Object.keys(CLIMATE_CELLS).forEach(function (w) {
    var set = mountain[w.toLowerCase()] = {};
    (CLIMATE_CELLS[w] || []).forEach(function (sq) { set[sq] = true; });
  });

  function squareClimate(world, pos) {
    var p = (pos && typeof pos.length === 'number') ? { x: Number(pos[0]), y: Number(pos[1]) } : pos;
    if (!p || !isFinite(p.x) || !isFinite(p.y)) { return null; }
    var sx = Math.floor(p.x / SQUARE), sy = Math.floor(p.y / SQUARE);
    var squares = mountain[world.toLowerCase()] || {};
    if (squares[sx + ',' + sy]) { return 'mountains'; }
    if (world.toLowerCase() === SOLSTHEIM) { return 'DLC2SolstheimLocation'; }
    if (typeof nearestCapital !== 'function') { return null; }
    return nearestCapital({ x: (sx + 0.5) * SQUARE, y: (sy + 0.5) * SQUARE });
  }

  function climateOf(actorId) {
    var cell = '';
    var pos = null;
    try {
      cell = String(mp.get(actorId, 'worldOrCellDesc') || '');
      pos = mp.get(actorId, 'pos');
    } catch (e) { cell = ''; }
    // Its own numbers mean nothing on the mainland's map, height included.
    if (ownSky(cell)) { return OWN_SKY; }
    if (cell.toLowerCase() === SOLSTHEIM) { return squareClimate(SOLSTHEIM, pos) || 'DLC2SolstheimLocation'; }
    var outdoors = false;
    try {
      outdoors = (typeof WORLDSPACES !== 'undefined' && WORLDSPACES && WORLDSPACES.has)
        ? WORLDSPACES.has(cell) : false;
    } catch (e2) { outdoors = false; }
    var hold = null;
    if (outdoors) {
      hold = squareClimate(TAMRIEL, pos);
    } else {
      // A room: the hold that claims it, else the capital nearest its numbers.
      if (typeof holdOfCell === 'function') { hold = holdOfCell(cell); }
      if (!hold && pos && typeof nearestCapital === 'function') {
        hold = nearestCapital(typeof pos.length === 'number' ? { x: pos[0], y: pos[1] } : pos);
      }
    }
    return hold || 'open';
  }

  // Runs on the owner's client. The world continues while the map is up
  // (#9497). Keep the latest regional weather for /place, but give the
  // camera the collection's World Map Weather until that menu closes.
  function applySky(ctx, idOfDesc) {
    try {
      var v = ctx.value, st = ctx.state, sp = ctx.sp;
      if (!v || typeof v !== 'object' || !st) { return; }
      var id = String(v.desc || '');
      var map = globalThis.thornswoodOpenMap;
      if (map && id) {
        if (map.desc !== id) {
          map.skyId = idOfDesc(sp, id);
          map.desc = map.skyId ? id : '';
        }
        if (map.applied) { return; }
        var defaults = sp.DefaultObjectManager.from(sp.Game.getFormEx(0x31));
        var form = defaults && defaults.getForm('WMWE');
        var atlas = form && sp.Weather.from(form);
        if (!atlas) { return; }
        atlas.forceActive(true);
        map.applied = true;
        // The sky on screen is no longer the cached regional sky. Apply the
        // newest payload on close even if it is identical to the old one.
        st.thornswoodSkyId = null;
        return;
      }

      // A new climate under the same sky needs no force (#8984). The same
      // value decoded afresh after a native load does (#6790).
      var was = st.thornswoodSkyPayload;
      if (st.thornswoodSkyId === id) {
        if (was === v) { return; }
        if (was && (was.climate !== v.climate || was.at !== v.at)) {
          st.thornswoodSkyPayload = v;
          return;
        }
      }
      if (!id) {
        // A worldspace with its own weather also owns its native map.
        sp.Weather.releaseOverride();
        if (map) { map.applied = false; map.skyId = 0; map.desc = ''; }
      } else {
        var local = idOfDesc(sp, id);
        var regional = local && sp.Game.getFormEx(local);
        var weather = regional && sp.Weather.from(regional);
        if (!weather) { return; }
        weather.forceActive(true);
      }
      // Native forms may be unavailable during a load. Cache success only.
      st.thornswoodSkyId = id;
      st.thornswoodSkyPayload = v;
    } catch (e) { }
  }

  try {
    mp.makeProperty(SKY_PROPERTY, {
      isVisibleByOwner: true,
      isVisibleByNeighbors: false,
      updateOwner: '(' + applySky.toString() + ')(ctx, ' + clientIdOfDesc() + ');',
      updateNeighbor: ''
    });
  } catch (e) { }

  /*
    THE SKY STAYS FORCED THROUGH A DOOR (#6487).

    The property carries the climate whose roll it is, as well as the sky.
    Until #6487 a report from indoors wrote an empty sky, and the owner's
    script let go of the forced weather (Weather.releaseOverride), so the
    game went back to picking its own weather while somebody was inside, and
    at a login the character came in under whatever sky was stored when they
    left. Coming back out, or into the world, the shared sky was forced again
    only once the next /place line reached the server, so the sky, and the
    light it gives, jumped a moment after every door and every login.

    Now indoors keeps the roll of the climate somebody walked in from, the
    climate written beside the last sky they had outdoors, and follows that
    climate's new rolls while they are inside. The door out is then the same
    sky as the room was. A worldspace with a sky of its own (#4319) is the
    one place the forced weather is let go, and the next place it is forced
    again is a different climate, which is meant to look different.
  */
  /*
    EVERY SKY CHANGE IS A LINE IN THE SERVER LOG (#8984). On 13 Dec 2026 a
    tester saw the weather change "like 5 times in the span of a few
    seconds" near Windstad Manor, and nothing could say why: the client's
    log kept on the box began three minutes later, and the server wrote
    nothing when it forced a new sky on somebody. Now each change says who,
    the climate and sky it was and is, and where they stood, by the cell and
    the point the climate was read from, so the next report of a jumping
    sky is read off the log instead of guessed at.
  */
  function skyLine(actorId, was, key) {
    var cell = '';
    var pos = null;
    try {
      cell = String(mp.get(actorId, 'worldOrCellDesc') || '');
      pos = mp.get(actorId, 'pos');
    } catch (e) { cell = ''; }
    var at = (pos && typeof pos.length === 'number')
      ? Math.round(pos[0]) + ',' + Math.round(pos[1]) + ',' + Math.round(pos[2]) : 'unknown';
    function said(k) {
      var bar = k.indexOf('|');
      return k.slice(0, bar) + ' (' + (k.slice(bar + 1) || 'no sky forced') + ')';
    }
    slog('sky for 0x' + Number(actorId).toString(16) + ': ' + (was ? said(was) : 'none') +
         ' -> ' + said(key) + ' in ' + (cell || 'unknown') + ' at ' + at);
  }

  function pushSky(actorId, desc, climate) {
    desc = String(desc || '');
    climate = String(climate || '');
    var key = climate + '|' + desc;
    if (pushed[actorId] === key) { return; }
    var was = pushed[actorId];
    // Remember only a value the server accepted, so the next sky update can
    // publish the same roll or release if this write was refused.
    try { mp.set(actorId, SKY_PROPERTY, { desc: desc, climate: climate, at: Date.now() }); }
    catch (e) {
      slog('could not publish shared sky to actor 0x' + Number(actorId).toString(16) +
           ' for sky ' + (desc || 'none') + ':', (e && e.message) || e);
      return;
    }
    pushed[actorId] = key;
    skyLine(actorId, was, key);
  }

  /*
    The climate an indoor sky follows: the one written with the last sky
    somebody had outdoors, or, for somebody who has not been outdoors on this
    server, the hold the room is in. A room no hold claims, with no climate
    before it, changes nothing: its coordinates are the room's own, not a
    place on the map, so they name no climate.
  */
  function indoorClimate(actorId) {
    var was = null;
    try { was = mp.get(actorId, SKY_PROPERTY); } catch (e) { was = null; }
    if (was && typeof was === 'object' && was.climate) { return String(was.climate); }
    var cell = '';
    try { cell = String(mp.get(actorId, 'worldOrCellDesc') || ''); } catch (e2) { cell = ''; }
    if (ownSky(cell)) { return OWN_SKY; }
    var hold = null;
    try { if (typeof holdOfCell === 'function') { hold = holdOfCell(cell); } } catch (e3) { hold = null; }
    return hold || '';
  }

  function pushClimate(actorId, climate) {
    if (climate === OWN_SKY) {
      // No forced sky: the game's own weather for that worldspace, which
      // the client reports and the meter reads like any other (#4319).
      pushSky(actorId, '', climate);
      return null;
    }
    var roll = ensureRoll(climate, Date.now());
    pushSky(actorId, roll && roll.id ? roll.desc : '', climate);
    return roll;
  }

  function skyAdjust(actorId, n) {
    n = n || {};
    var indoors = n.place === 'indoors' || !!n.roof;
    if (indoors) {
      // The meter reads no sky under a roof. The owner's game keeps the
      // forced one, so the door out is the sky the room was (#6487).
      var inside = indoorClimate(actorId);
      if (inside) { pushClimate(actorId, inside); }
      return { sky: n.sky || '', place: n.place || '', id: 0, indoors: true };
    }
    var climate = climateOf(actorId);
    if (climate === OWN_SKY) {
      pushClimate(actorId, climate);
      return { sky: n.sky || '', place: n.place || '', id: 0, kind: '', climate: climate, until: 0 };
    }
    var roll = pushClimate(actorId, climate);
    var place = n.place || '';
    var sky = n.sky || '';
    if (roll && roll.id) {
      // By plugin, as the needs record keeps it (#9874).
      sky = roll.desc;
      // Ground snow stays the snow place. A clear sky is not that place,
      // and a snow roll does not turn bare ground into it. Falling snow
      // is still the weather record, read by exposure, not this place.
      // Rain may mark bare ground. A clear or cloudy roll puts that back.
      if (place === 'outdoors' || place === 'rain') {
        if (roll.kind === 'clear' || roll.kind === 'cloudy') {
          if (place === 'rain') { place = 'outdoors'; }
        } else if (roll.kind === 'rain') {
          if (place === 'outdoors') { place = 'rain'; }
        }
      }
    }
    return {
      sky: sky, place: place, id: roll ? roll.id : 0,
      kind: roll ? roll.kind : '', climate: climate,
      until: roll ? roll.until : 0
    };
  }

  /*
    THE SKY A CHARACTER LOGS IN UNDER (#6487). The engine's last word before
    it hands a character that already exists to its owner's game (spawn.ts in
    the fork asks g.__thornswoodSpawn.loading, set at the end of this block)
    so the sky the owner's game loads with is today's roll for where the
    character stands, not the one stored when they logged out. Where they
    stand is the place their meters last settled at.
  */
  function loading(actorId) {
    var n = null;
    try {
      var needs = g.__thornswoodNeeds;
      if (needs && typeof needs.read === 'function') { n = needs.read(actorId); }
    } catch (e) { n = null; }
    skyAdjust(actorId, n || {});
  }

  g.__thornswoodSeason = {
    WEEK: WEEK,
    SHIFT: SHIFT,
    seasonAt: seasonName,
    outdoorShift: function (now) {
      var name = seasonName(now || Date.now());
      return name === 'winter' ? -state.winterCold : SHIFT[name];
    },
    winterCold: function () { return state.winterCold; },
    setWinterCold: function (n) {
      if (!validCold(n)) { return false; }
      var before = state.winterCold; state.winterCold = n;
      if (!saveState()) { state.winterCold = before; return false; }
      return true;
    },
    YIELD: YIELD,
    COOLING: COOLING,
    seasonYield: seasonYield,
    yieldWord: yieldWord,
    coolingShare: function (now) { return COOLING[seasonName(now || Date.now())]; },
    allows: allows,
    grownMs: grownMs,
    odds: adjusted,
    ensureRoll: ensureRoll,
    climateOf: climateOf,
    // Whether the season reaches where this actor or container stands:
    // false in a worldspace with coordinates of its own (#4319).
    seasonHere: function (id) { return climateOf(id) !== OWN_SKY; },
    // A snowy climate, and the height of the high mountains: cold storage
    // for food is a chest in one (#3163, the spoilage block).
    snowy: function (climate) { return Object.prototype.hasOwnProperty.call(SNOWY, String(climate || '')); },
    high: HIGH,
    skyAdjust: skyAdjust,
    loading: loading,
    // The count for all time, as a new server's first start sets it: a
    // harness sets a year with it. Staff turn the season with turnTo.
    setEpoch: function (ms) {
      var before=state.epoch,earlier=state.earlier;state.epoch=Number(ms)||Date.now();state.earlier=[];
      if(!saveState()){state.epoch=before;state.earlier=earlier;return false;}return true;
    },
    // Staff pick a season on Time and weather: ms is the new count, from
    // now on. The count until now is kept with the moment it stopped, so
    // the time before keeps the season it had (#10646).
    turnTo: function (ms) {
      var before=state.epoch,now=Date.now(),next=Number(ms)||now;
      if(next===before)return true;
      state.earlier.push({until:now,epoch:before});state.epoch=next;
      if(!saveState()){state.earlier.pop();state.epoch=before;return false;}return true;
    },
    skyView:function(){return Object.keys(state.rolls).map(function(k){var r=state.rolls[k];return {climate:k,kind:r.kind,desc:r.desc,until:r.until};});},
    staffWeather:staffWeather,
    staffWeatherView:function(){return weatherView(Date.now());},
    epoch: function () { return state.epoch; },
    resetRolls: function () { state.rolls = {}; saveState(); },
    // When the season at t gives way to the next one. Time before the first
    // count is spring, and that spring runs a whole week from the count.
    turnsAt: function (t) {
      var epoch = epochAt(t), idx = t < epoch ? 0 : seasonIndex(t), next = epoch + (idx + 1) * WEEK, stops = countEndsAt(t);
      return stops < next ? stops : next;
    }
  };
  /*
    The spawn hook is this block's since #8085 took durability's pre-#1651
    record pass out. A session that ended in staff flight is first set down
    where the flight took off (#8935, the staff tools block), so the sky
    below is written for where the character will stand. A failure in either
    is logged with the actor and the login goes on: under the place and the
    sky stored at logout.
  */
  g.__thornswoodSpawn = g.__thornswoodSpawn || {};
  g.__thornswoodSpawn.loading = function (actorId) {
    try {
      var staffTools = g.__thornswoodStaffTools;
      if (staffTools && typeof staffTools.loading === 'function') { staffTools.loading(actorId); }
    } catch (e1) {
      slog('staff tools could not set', Number(actorId).toString(16), 'down where its flight took off:', e1);
    }
    try { loading(actorId); } catch (e) {
      slog('could not write the sky of', Number(actorId).toString(16), 'at login:', e);
    }
  };
  slog('season is', seasonName(Date.now()));
})();
// ==== end thornswood season ====

