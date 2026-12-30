// TRADE CARTS BUNDLE BEGIN
// Built by scripts\dev\Build-TradeCargoGamemode.js out of game\trade-carts.js. Do not hand edit.
const TRADE_CARTS = (function () {
const module = { exports: {} };
'use strict';
/*
  TRADE CARTS: THE STOP, THE ROAD AND THE RAID (#3158).

  Patrick, 22 Oct 2026, on his report page (docs/DECIDED.md):
    - people drive the carts that move goods between holds;
    - a shipment is lost only when people raid it, never by chance.

  game\trade-cargo.js is the manifest, created driven: a "port" is a cart stop
  and a "route" a road, and a cart leaves only with a driver and comes in only
  with them (pullIn). This file is what a person meets, as views and as the
  words the panel sends back. It never touches the world: the trade carts
  block of gamemode.js hands it what the server knows and does what it says,
  the way game\trade-ship-dock.js serves the ships.

  THE STOP. A cart stop is a container already in the world that staff picked
  (its reference, the stop's crate), with no new plugin, as a ship's dock is.
  E on it opens the stop panel and never the container. Staff put carts at a
  stop. Anyone loads a cart standing there, for anyone in the world.

  THE ROAD. Whoever has loaded something on a cart may drive it to a stop a
  road leads to; nothing about who drives it, where or when is decided here.
  The cart then goes with its driver: it is on the road until the driver
  presses the far stop's crate. The road's minutes, staff data, are the least
  time a loaded cart takes, so a carriage ride or a teleport does not bring it
  in sooner; walking or riding the road takes what it takes. One person drives
  one cart at a time.

  THE RAID. While a cart is on the road, anyone close to its driver, with both
  in the world, may open it from Raid cart beside the driver under Near you on
  P and take what is aboard. The manifest records who took what; whether it
  was a robbery is roleplay, the rule ships have at a dock (#511). The driver
  cannot raid their own cart. Nothing is ever lost any other way: no chance,
  no clock, no weather.

  A DRIVER WHO LEAVES (#4677). Patrick, 26 Oct 2026: the cart stays where the
  driver left it, and anybody there can raid it until the driver comes back.
  The server keeps a character that leaves the world where it stood, so the
  cart is where its driver's character is: anyone close to that spot finds it
  under Carts left on the road on P, with Raid cart. The driver is told of a
  take as it happens while in the world; one who was away is told on coming
  back what was taken, and drives on from there.

  WHAT IT NEVER DECIDES. Prices, pay and contracts: a haul on the notice
  board (#1393) pays whoever carries goods, and a cart is how a lot of them
  go. Coin is not cargo, here as on a ship.
*/

var GOLD_BASE = 15;
var MINUTE = 60 * 1000;
var KEY_RE = /^[a-z0-9][a-z0-9:_.-]{0,63}$/;
var WORD = '/cart';
/* The words game\trade-ship-dock.js editDraft uses, for a cart stop and a road. */
var WORDS = { place: 'stop', crate: 'cart stop', route: 'road' };

function copy(v) { return JSON.parse(JSON.stringify(v)); }
function whole(n) { return Number.isInteger(n) && n > 0; }
function hex(n) { return (Number(n) >>> 0).toString(16); }
function same(a, b) { return !!a && !!b && a.actor === b.actor && a.profile === b.profile; }
function isCoin(baseId) { return (Number(baseId) >>> 0) === GOLD_BASE; }

function routeOf(routes, from, to) {
  var list = (routes && routes.routes) || [];
  for (var i = 0; i < list.length; i++) {
    if (list[i].from === from && list[i].to === to) { return list[i]; }
  }
  return null;
}
function stopOf(routes, key) {
  var list = (routes && routes.ports) || [];
  for (var i = 0; i < list.length; i++) { if (list[i].key === key) { return list[i]; } }
  return null;
}
function nameOfStop(routes, key) { var s = stopOf(routes, key); return s ? s.name : key; }

/* When a cart leaves and the soonest it can come in: now, and now plus its road's minutes. */
function road(routes, from, to, now) {
  var r = routeOf(routes, from, to);
  if (!r) { throw new Error('No road leads from here to there.'); }
  if (!Number.isInteger(now) || now < 0) { throw new Error('The time cannot be verified.'); }
  return { at: now, arriveAt: now + r.minutes * MINUTE };
}

/* The cart this character is driving, or ''. */
function cartOfDriver(state, me) {
  var holds = (state && state.holds) || {};
  var ids = Object.keys(holds).sort();
  for (var i = 0; i < ids.length; i++) {
    var s = holds[ids[i]] && holds[ids[i]].sailing;
    if (s && same(s.driver, me)) { return ids[i]; }
  }
  return '';
}

/* Whether this character has loaded something still aboard this cart, which is who may drive it. */
function hasLoaded(state, id, me) {
  var h = state && state.holds && state.holds[id];
  if (!h) { return false; }
  return Object.keys(h.lines).some(function (k) { return h.lines[k].aboard > 0 && same(h.lines[k].by, me); });
}

/*
  THE PANEL'S WORDS. Sent by game\ui\thornswood-ship.js and the P panel, never
  typed (Patrick, 4 Oct: no chat commands for what people do). Answers
  { verb, ... } or { why } for anything it does not know.

    /cart close
    /cart load <cart> <base hex> <mark> <count> <for actor hex>
    /cart drive <cart> <stop>
    /cart pullin <cart>
    /cart collect <cart> <line> <count>
    /cart return <cart> <line> <count>
    /cart raid <driver actor hex>          from Near you on P
    /cart take <cart> <line> <count>       in the raid
    /cart staff
    /cart draft <edit ...>                 see trade-ship-dock.js editDraft
    /cart confirm <base>
    /cart add <stop>                       a new cart at a stop, staff only
    /cart bring <cart>                     staff bring in a cart on the road
*/
function parse(parts) {
  var p = Array.isArray(parts) ? parts.map(function (x) { return String(x); }) : [];
  var verb = String(p[1] || '').toLowerCase();
  var n = function (s) { return /^[0-9]{1,9}$/.test(String(s)) ? Number(s) : NaN; };
  var h = function (s) { return /^[0-9a-f]{1,8}$/i.test(String(s)) ? parseInt(s, 16) >>> 0 : NaN; };
  var key = function (s) { return typeof s === 'string' && KEY_RE.test(s) ? s : ''; };
  if (verb === 'close' || verb === 'staff') { return { verb: verb }; }
  if (verb === 'load') {
    var l = { verb: 'load', cart: key(p[2]), base: h(p[3]), mark: String(p[4]), count: n(p[5]), forActor: h(p[6]) };
    if (!l.cart || !whole(l.base) || !/^[0-9a-f]{24}$/.test(l.mark) || !whole(l.count) || !whole(l.forActor)) { return { why: 'That load cannot be read.' }; }
    return l;
  }
  if (verb === 'drive') {
    var d = { verb: 'drive', cart: key(p[2]), to: key(p[3]) };
    return d.cart && d.to ? d : { why: 'That road cannot be read.' };
  }
  if (verb === 'pullin' || verb === 'bring') {
    var b = { verb: verb, cart: key(p[2]) };
    return b.cart ? b : { why: 'Say which cart.' };
  }
  if (verb === 'collect' || verb === 'return' || verb === 'take') {
    var c = { verb: verb, cart: key(p[2]), line: n(p[3]), count: n(p[4]) };
    return c.cart && whole(c.line) && whole(c.count) ? c : { why: 'That cannot be read.' };
  }
  if (verb === 'raid') {
    var r = { verb: 'raid', driver: h(p[2]) };
    return whole(r.driver) ? r : { why: 'Say whose cart.' };
  }
  if (verb === 'draft') { return { verb: 'draft', edit: p.slice(2) }; }
  if (verb === 'confirm') { return p[2] ? { verb: 'confirm', base: String(p[2]), reason:p.slice(3).join(' ').trim().slice(0,200) } : { why: 'That confirm cannot be read.' }; }
  if (verb === 'add') {
    var a = { verb: 'add', stop: key(p[2]) };
    return a.stop ? a : { why: 'Say which stop.' };
  }
  return { why: 'The cart does not know that.' };
}

/*
  WHAT A PERSON SEES AT A CART STOP. input:
    reg       the carts' register (routes, ships, state)
    stop      the stop key of the crate pressed
    viewer    { actor, profile }, the character at the crate
    staff     true for staff, who see every line
    pack      [{ baseId, mark, count, name }], what they carry, coin left out by the caller
    people    [{ actor, profile, name }], who a load can be for, the viewer first
    nameOf    function (party) -> the name to show, or '' when it cannot be read
    itemName  function (entry) -> the name of a piece
    now       the time
  Lines are shown only to whoever they concern: the one they are for, the one
  who loaded them, and staff.
*/
function stopView(input) {
  var reg = input.reg, stop = stopOf(reg.routes, input.stop);
  if (!stop) { return { open: false }; }
  var me = input.viewer, max = reg.ships.MAX_LINES, now = input.now;
  var nameOf = input.nameOf || function () { return ''; };
  var itemName = input.itemName || function () { return 'Goods'; };
  var driving = cartOfDriver(reg.state, me);
  var carts = [], incoming = [];
  Object.keys(reg.state.holds).sort().forEach(function (id) {
    var h = reg.state.holds[id];
    if (h.sailing) {
      if (h.sailing.to === stop.key) {
        var mine = same(h.sailing.driver, me);
        var left = Math.max(0, Math.ceil((h.sailing.arriveAt - now) / MINUTE));
        incoming.push({ id: id, from: nameOfStop(reg.routes, h.sailing.from), driver: h.sailing.driver ? (mine ? 'You' : nameOf(h.sailing.driver) || 'Somebody') : '', dueIn: left,
                        dueMs: Math.max(0,h.sailing.arriveAt-now), mine: mine, canPullIn: mine && left === 0 });
      }
      return;
    }
    if (h.port !== stop.key) { return; }
    var lines = reg.ships.aboard(reg.state, id).map(function (l) {
      var line = h.lines[String(l.line)];
      var forMe = same(l.for, me), loaded = same(l.by, me);
      return {
        line: l.line, item: itemName(l.entry), count: l.entry.count,
        shown: forMe || loaded || input.staff === true,
        forName: l.for ? (forMe ? 'you' : (nameOf(l.for) || 'someone')) : 'nobody now',
        canCollect: forMe && line.from !== h.port,
        canReturn: loaded && line.from === h.port
      };
    });
    var used = reg.ships.used(reg.state, id);
    var others = lines.filter(function (l) { return !l.shown; }).length;
    var mayDrive = !driving && (hasLoaded(reg.state, id, me) || input.company===true);
    carts.push({
      id: id, used: used, max: max,
      lines: lines.filter(function (l) { return l.shown; }).map(function (l) { delete l.shown; return l; }),
      others: others,
      canLoad: used < max,
      drive: mayDrive ? reg.routes.routes.filter(function (r) { return r.from === stop.key; }).map(function (r) {
        return { to: r.to, name: nameOfStop(reg.routes, r.to), minutes: r.minutes };
      }) : []
    });
  });
  return {
    open: true, mode: 'stop', kind: 'cart', word: WORD,
    stop: { key: stop.key, name: stop.name },
    carts: carts, incoming: incoming,
    driving: driving ? { id: driving, to: nameOfStop(reg.routes, reg.state.holds[driving].sailing.to), dueMs:Math.max(0,reg.state.holds[driving].sailing.arriveAt-now), voyageMs:reg.state.holds[driving].sailing.arriveAt-reg.state.holds[driving].sailing.at } : null,
    pack: (input.pack || []).filter(function (p) { return !isCoin(p.baseId); }).map(function (p) {
      return { base: hex(p.baseId), mark: p.mark, count: p.count, name: p.name };
    }),
    people: (input.people || []).map(function (p) {
      return { actor: hex(p.actor), name: same(p, me) ? 'Yourself' : p.name };
    })
  };
}

/*
  WHAT A RAIDER SEES: every piece aboard the cart, with no name of whom it is
  for or who loaded it. Each line can be taken.
*/
function raidView(input) {
  var reg = input.reg, h = reg.state.holds[input.cart];
  if (!h || !h.sailing) { return { open: false }; }
  var itemName = input.itemName || function () { return 'Goods'; };
  return {
    open: true, mode: 'raid', kind: 'cart', word: WORD,
    cart: input.cart, driver: input.driverName || 'somebody',
    road: { from: nameOfStop(reg.routes, h.sailing.from), to: nameOfStop(reg.routes, h.sailing.to) },
    lines: reg.ships.aboard(reg.state, input.cart).map(function (l) {
      return { line: l.line, item: itemName(l.entry), count: l.entry.count };
    })
  };
}

/* The carts on the road, for the staff panel: where from and to, how long left, and whether a driver is still named. */
function onRoad(reg, now, nameOf) {
  var out = [];
  Object.keys(reg.state.holds).sort().forEach(function (id) {
    var s = reg.state.holds[id].sailing;
    if (!s) { return; }
    out.push({ id: id, from: nameOfStop(reg.routes, s.from), to: nameOfStop(reg.routes, s.to),
               dueIn: Math.max(0, Math.ceil((s.arriveAt - now) / MINUTE)), dueMs:Math.max(0,s.arriveAt-now), driver: !!s.driver,
               driverName: s.driver && nameOf ? nameOf(s.driver) || 'Somebody' : '',
               raids: reg.state.holds[id].outs.filter(function(o){ return o.how==='taken' && o.receipt!==null && o.at>=s.at; }).length });
  });
  return out;
}

/*
  Every journey with a driver named, as [{ cart, driver, to }], for the
  block to find the ones whose driver is away and near whom (#4677).
*/
function journeys(reg) {
  var out = [];
  Object.keys(reg.state.holds).sort().forEach(function (id) {
    var s = reg.state.holds[id].sailing;
    if (!s || !s.driver) { return; }
    out.push({ cart: id, driver: copy(s.driver), to: nameOfStop(reg.routes, s.to) });
  });
  return out;
}

/*
  What a driver back in the world is told of the takes made while away
  (#4677): what went, with no name of who took it (the raid's rule, #3158),
  and where the cart is still bound. '' when nothing was taken.
*/
function awayLine(reg, cart, untold, itemName) {
  if (!untold || !untold.length) { return ''; }
  var name = itemName || function () { return 'Goods'; };
  var s = reg.state.holds[cart] && reg.state.holds[cart].sailing;
  var parts = untold.map(function (u) { return u.count + ' ' + name(u.entry); });
  var list = parts.length === 1 ? parts[0] : parts.slice(0, -1).join(', ') + ' and ' + parts[parts.length - 1];
  return 'While you were away, somebody took ' + list + ' from your cart. ' +
    (s ? 'The rest is still aboard, and you can drive on to ' + nameOfStop(reg.routes, s.to) + '.' : '');
}

module.exports = {
  GOLD_BASE: GOLD_BASE, WORD: WORD, WORDS: copy(WORDS),
  isCoin: isCoin, road: road, cartOfDriver: cartOfDriver, hasLoaded: hasLoaded,
  parse: parse, stopView: stopView, raidView: raidView, onRoad: onRoad,
  journeys: journeys, awayLine: awayLine
};
return module.exports;
})();
// TRADE CARTS BUNDLE END
(function () {
  'use strict';
  var g = (typeof globalThis !== 'undefined' ? globalThis : this);
  var fs = require('fs'), path = require('path');
  function clog() {
    var a = Array.prototype.slice.call(arguments);
    if (typeof log === 'function') { log.apply(null, ['[carts]'].concat(a)); } else { console.log('[thornswood] [carts] ' + a.join(' ')); }
  }
  function copy(v) { return JSON.parse(JSON.stringify(v)); }

  // Where the register is: the privDir server-settings.json names, read the
  // way the ships block reads it (#2871), so a settings file that will not
  // read names no folder and nothing is guessed.
  var privDir = 'private';
  var settingsWhy = '';
  try {
    var cfg = JSON.parse(String(fs.readFileSync('server-settings.json', 'utf8')).replace(/^\uFEFF/, ''));
    if (cfg && cfg.privDir) { privDir = String(cfg.privDir); }
  } catch (e) { settingsWhy = String((e && (e.code || e.message)) || e); }
  var FILE = path.resolve(privDir, 'trade-carts.json');

  var unreadable = settingsWhy ? 'server-settings.json could not be read' : '';
  var reg = null;
  (function read() {
    if (unreadable) { return; }
    var t = null;
    try { t = fs.readFileSync(FILE, 'utf8'); }
    catch (e) { if (!e || e.code !== 'ENOENT') { unreadable = String((e && e.code) || e); } }
    if (unreadable) { return; }
    try {
      reg = TRADE_CARGO.openRegister(packText(mp, t, 'in', FILE), { driven: true });
      migratePackText(mp, t, FILE, writeRegister);
    }
    catch (e2) { unreadable = String((e2 && e2.message) || e2); reg = null; }
  })();
  if (settingsWhy) {
    clog('server-settings.json could not be read (' + settingsWhy + '), so where the carts\' register is is not known: the carts hold nothing at this start and nothing is written until it is put right');
  } else if (unreadable) {
    clog(FILE, 'could not be read (' + unreadable + '), so the carts hold nothing at this start and nothing is written over it until it is put right');
  }

  function writeRegister(text) {
    fs.mkdirSync(path.dirname(FILE), { recursive: true });
    mp.writeFileWhole(FILE, text);
  }

  function commit(next) {
    if (unreadable || !reg) { return false; }
    try {
      // A line closed more than 30 days ago goes as the register writes (#4576).
      next.ships.forget(next.state, Date.now());
      // Its pieces kept by plugin (#6245, packText).
      var text = packText(mp, TRADE_CARGO.saveRegister(next), 'out', FILE);
      writeRegister(text);
    } catch (e) {
      clog('could not write', FILE + ':', (e && e.message) || e);
      return false;
    }
    reg = next;
    return true;
  }

  function release(who) {
    var none = { loaders: 0, recipients: 0, receivers: 0, drivers: 0 };
    if (unreadable || !reg) { return { counts: none, saved: false }; }
    var next = { routes: reg.routes, ships: reg.ships, state: copy(reg.state) };
    var c = reg.ships.release(next.state, who);
    if (!c.loaders && !c.recipients && !c.receivers && !c.drivers) { return { counts: c, saved: true }; }
    return { counts: c, saved: commit(next) };
  }
  if (typeof g.__thornswoodRelease === 'function') { g.__thornswoodRelease('carts', release); }

  if (reg) {
    var n = TRADE_CARGO.countsOf(reg);
    clog('ready, on:',
         n.ports, 'stop(s),', n.routes, 'road(s),', n.holds, 'cart(s),', n.sailing, 'on the road,',
         n.aboard, 'piece(s) aboard,', n.pending, 'being handed out');
    if (n.pending) {
      clog(n.pending, 'piece(s) were being handed out when the server stopped; they stay counted on the manifest until each is finished or undone, and their cart cannot leave before');
    }
  }

  var H = g.__thornswoodCargoHands;
  if (reg && !H) {
    clog('the trade ships block did not hand over what goes between a pack and a manifest, so nobody meets a cart at this start');
  }
  if (reg && H) {
    var act = function (name) {
      return function () {
        var next = { routes: reg.routes, ships: reg.ships, state: copy(reg.state) };
        var r = reg.ships[name].apply(null, [next.state].concat(Array.prototype.slice.call(arguments)));
        if (!commit(next)) { throw new Error('The carts\' book could not be written, so nothing changed.'); }
        return r;
      };
    };

    // A load onto a cart, once its take out of the pack is saved (#5908).
    H.landers['cart-load'] = function (row, landed) {
      return H.landAboard(row, landed, function () { return reg.state.receipts; }, act('load'));
    };

    /*
      The panel is the ships' (game\ui\thornswood-ship.js), told it is a cart
      by kind and word in the view; this property reaches it the way the
      ships' does.
    */
    var CART_VIEW_PROPERTY = 'thornswoodCartView';
    try {
      mp.makeProperty(CART_VIEW_PROPERTY, {
        isVisibleByOwner: true, isVisibleByNeighbors: false,
        updateOwner: [
          '(function(){',
          '  try {',
          '    var v = ctx.value;',
          '    if (!v || typeof v !== "object") { return; }',
          '    var st = ctx.state;',
          '    if (!st || st.thornswoodCartAt === v.at) { return; }',
          '    st.thornswoodCartAt = v.at;',
          '    var body = JSON.stringify(v);',
          '    ctx.sp.browser.executeJavaScript("(function(){try{var d=" + body + ";if(window.thornswoodShip&&window.thornswoodShip.setData){window.thornswoodShip.setData(d);}}catch(e){}})();");',
          '  } catch (e) { }',
          '})();'
        ].join('\n'),
        updateNeighbor: ''
      });
    } catch (eProp) { /* made by an earlier load, or no world here. harmless. */ }

    // A cart's road clock is independent of the stop panel: it stays on the
    // driver's HUD after they close the crate and is restored at reconnect.
    var CART_JOURNEY_PROPERTY = 'thornswoodCartJourney';
    try {
      mp.makeProperty(CART_JOURNEY_PROPERTY, {
        isVisibleByOwner:true, isVisibleByNeighbors:false, updateNeighbor:'',
        updateOwner:'(function(){try{var body=JSON.stringify(ctx.value);ctx.sp.browser.executeJavaScript("window.thornswoodCartJourney="+body+";if(window.thornswoodShip){window.thornswoodShip.setJourney(window.thornswoodCartJourney);}");}catch(e){ctx.sp.printConsole("cart road clock could not be drawn: "+e);}})();'
      });
    } catch (e) { clog('cart road clock property unavailable:',e); }
    var roadClocks = {};
    function roadClockTick() {
      var online;
      try { online=mp.get(0,'onlinePlayers') || []; } catch(e) { clog('road clock could not list drivers:',e); return; }
      var present={};
      online.forEach(function(id){
        try {
          var cart=TRADE_CARTS.cartOfDriver(reg.state,H.partyOf(id));
          var sailing=cart && reg.state.holds[cart].sailing;
          var key=sailing ? cart+':'+sailing.at+':'+sailing.arriveAt+':'+sailing.to : '';
          present[id]=key;
          if (roadClocks[id]===key) return;
          var target=sailing && reg.routes.ports.filter(function(p){return p.key===sailing.to;})[0];
          mp.set(id,CART_JOURNEY_PROPERTY,sailing ? {id:cart,to:target?target.name:sailing.to,dueMs:Math.max(0,sailing.arriveAt-Date.now()),voyageMs:sailing.arriveAt-sailing.at} : null);
        } catch(e) { clog('road clock could not update:',e); delete present[id]; }
      });
      roadClocks=present;
    }
    if (typeof setInterval==='function') {
      if(g.__thornswoodCartRoadClock) clearInterval(g.__thornswoodCartRoadClock);
      g.__thornswoodCartRoadClock=setInterval(roadClockTick,5000);
    }

    var SESSION_MS = 10 * 60 * 1000;   // a stop panel left open this long asks for the crate again
    var CRATE_MS = 60 * 1000;          // staff press a container, then the staff panel, within a minute
    var NEAR = 400;                    // the reach of a stop's crate, the same as a dock's
    var RAID_REACH = 700;              // how close a raider stands to the driver: a trade's 10 metres
    var sessions = {}, drafts = {}, crateSeen = {}, viewAt = 0;
    var RUN = (function () {
      try { if (typeof serverRunId === 'function') { return String(serverRunId()); } } catch (eRun) { }
      return Date.now().toString(36) + '-' + Math.floor(Math.random() * 1e9).toString(36);
    })();
    /* A cart receipt's name is cart-kind:RUN:n, n kept on globalThis beside the run, as the ships keep theirs (#4928). */
    function receipt(kind) {
      var n = (Number(g.__thornswoodCartReceiptN) || 0) + 1;
      g.__thornswoodCartReceiptN = n;
      return 'cart-' + kind + ':' + RUN + ':' + n;
    }

    function hook(name, pid) {
      if(name==='__thornswoodIsStaff'&&g.__thornswoodStaffPermissions)return g.__thornswoodStaffPermissions.allows(pid,'world','staff');
      if(name==='__thornswoodIsAdmin'&&g.__thornswoodStaffPermissions)return g.__thornswoodStaffPermissions.allows(pid,'trade','admin');
      var f = g[name];
      try { return typeof f === 'function' && !!f(Number(pid) || 0); } catch (e) { return false; }
    }
    function online(actorId) {
      var list = [];
      try { list = mp.get(0, 'onlinePlayers') || []; } catch (e) { list = []; }
      return list.some(function (id) { return (Number(id) >>> 0) === (Number(actorId) >>> 0); });
    }
    function within(a, b, reach) {
      try {
        var cell = mp.get(a, 'worldOrCellDesc');
        if (typeof cell !== 'string' || !cell || cell !== mp.get(b, 'worldOrCellDesc')) { return false; }
        var p = mp.get(a, 'pos'), q = mp.get(b, 'pos');
        var dx = p[0] - q[0], dy = p[1] - q[1], dz = p[2] - q[2];
        return dx * dx + dy * dy + dz * dz <= reach * reach;
      } catch (e) { return false; }
    }
    function tell(actorId, text) {
      var t = g.__thornswoodToProfile;
      try { if (typeof t === 'function') { t(H.profileOf(actorId), text); } } catch (e) { }
    }

    function push(actorId, view) {
      viewAt = Math.max(Date.now(), viewAt + 1);
      view.at = viewAt;
      // The pack's items by plugin in what the property keeps (#6245).
      if (Array.isArray(view.pack)) { view.pack = rowsByWord(view.pack); }
      try { mp.set(actorId, CART_VIEW_PROPERTY, view); } catch (e) { }
      return view;
    }
    function shut(actorId) { sessions[actorId] = null; push(actorId, { open: false, kind: 'cart', word: TRADE_CARTS.WORD }); }
    function crateOf(actorId) {
      var c = crateSeen[actorId];
      return c && Date.now() - c.at <= CRATE_MS ? c : null;
    }
    function pushStop(actorId, profileId, said) {
      var staff = hook('__thornswoodIsStaff', profileId);
      var v = TRADE_CARTS.stopView({
        reg: reg, stop: sessions[actorId].stop, viewer: H.partyOf(actorId), staff: staff, company:hook('__thornswoodIsCompany',profileId),
        pack: H.list(actorId), people: H.people(actorId), nameOf: H.namesFor(actorId, staff), itemName: H.itemName, now: Date.now()
      });
      v.note = said || '';
      return push(actorId, v);
    }
    function pushRaid(actorId, said) {
      var s = sessions[actorId];
      var v = TRADE_CARTS.raidView({ reg: reg, cart: s.cart, driverName: H.seenBy(actorId, H.partyOf(s.driver)), itemName: H.itemName });
      if (v.open) { v.note = said || ''; v.taken = (s.taken || []).slice(); return push(actorId, v); }
      sessions[actorId] = null;
      if (said) { tell(actorId, said); }
      return push(actorId, { open: false, kind: 'cart', word: TRADE_CARTS.WORD });
    }
    function pushStaff(actorId, profileId, said) {
      var v = TRADE_DOCK.staffView(TRADE_CARGO, reg, drafts[profileId] || null, crateOf(actorId),
                                   { nameOf: H.nameOf, itemName: H.itemName });
      v.kind = 'cart';
      v.word = TRADE_CARTS.WORD;
      v.onRoad = TRADE_CARTS.onRoad(reg, Date.now(), H.nameOf);
      var counts = reg.ships.roadRaidCounts(reg.state);
      v.inForce.routes.forEach(function (r) { r.raids = counts[r.from + '>' + r.to] || 0; });
      v.note = said || '';
      return push(actorId, v);
    }

    /* One piece of a line into one pack, through a receipt, the way a ship hands out. Answers the entry and the out's seq. */
    function handOut(actorId, cart, line, count, how) {
      var out = act('begin')(cart, line, count, how, H.partyOf(actorId), Date.now());
      try { H.give(actorId, out.entry); } catch (eGive) {
        act('undo')(cart, out.out);
        throw new Error('It could not be put in your pack, so it stays on the cart.');
      }
      try { act('finish')(cart, out.out, receipt(how === 'taken' ? 'credit:take' : 'credit')); } catch (eFinish) {
        clog('handed', JSON.stringify(out.entry), 'from', cart, 'to', String((Number(actorId) >>> 0).toString(16)),
             'but could not mark it finished:', (eFinish && eFinish.message) || eFinish);
        throw new Error('It is in your pack, but the carts\' book could not be written. Tell staff with /helpme.');
      }
      return { entry: out.entry, seq: out.out };
    }

    function stopWord(w, actorId) {
      var stop = sessions[actorId].stop;
      var me = H.partyOf(actorId);
      var h = reg.state.holds[w.cart];
      if (!h) { throw new Error('There is no such cart.'); }
      if (w.verb === 'pullin') {
        if (!h.sailing || h.sailing.to !== stop) { throw new Error('That cart is not on its way here.'); }
        var left = Math.ceil((h.sailing.arriveAt - Date.now()) / 60000);
        if (left > 0 && TRADE_CARTS.cartOfDriver(reg.state, me) === w.cart) {
          throw new Error('A loaded cart takes longer on this road than you have been on it: it comes in here in ' + left + ' more minute(s).');
        }
        act('pullIn')(w.cart, Date.now(), me);
        roadClockTick();
        clog('a cart came in at', stop);
        return 'The cart is in.';
      }
      if (h.sailing || h.port !== stop) { throw new Error('That cart is not at this stop.'); }
      if (w.verb === 'collect') { handOut(actorId, w.cart, w.line, w.count, 'delivered'); return 'Collected.'; }
      if (w.verb === 'return') { handOut(actorId, w.cart, w.line, w.count, 'returned'); return 'Taken back.'; }
      if (w.verb === 'drive') {
        if (H.loadsWaiting('cart-load', w.cart)) { throw new Error('Something is still being loaded. The cart leaves once that is on it.'); }
        var driving = TRADE_CARTS.cartOfDriver(reg.state, me);
        if (driving) { throw new Error('You are already driving a cart.'); }
        if (!TRADE_CARTS.hasLoaded(reg.state, w.cart, me) && !hook('__thornswoodIsCompany', H.profileOf(actorId))) { throw new Error('Only a Trading Company member or somebody with goods of their own on it drives a cart.'); }
        var t = TRADE_CARTS.road(reg.routes, stop, w.to, Date.now());
        act('depart')(w.cart, w.to, t.at, t.arriveAt, me);
        var to = reg.routes.ports.filter(function (p) { return p.key === w.to; })[0];
        roadClockTick();
        clog('a cart left', stop, 'for', w.to);
        return 'You drive the cart off. Press the cart stop at ' + (to ? to.name : w.to) + ' when you get there; it comes in no sooner than ' +
          Math.round((t.arriveAt - t.at) / 60000) + ' minutes from now.';
      }
      // load: coin, a full cart and the recipient are refused before the pack is touched.
      if (TRADE_CARTS.isCoin(w.base)) { throw new Error('Coin is not cargo.'); }
      if (reg.ships.used(reg.state, w.cart) >= reg.ships.MAX_LINES) { throw new Error('The cart is full.'); }
      var forWho = null;
      H.people(actorId).forEach(function (p) { if (p.actor === w.forActor) { forWho = { actor: p.actor, profile: p.profile }; } });
      if (!forWho) { throw new Error('Who it is for has to be here, in the world.'); }
      if (H.loadsWaiting('cart-load', w.cart) + reg.ships.used(reg.state, w.cart) >= reg.ships.MAX_LINES) { throw new Error('The cart is full.'); }
      var took = H.loadOut('cart-load', actorId, w.cart, w.base, w.mark, w.count, me, forWho);
      if (took.why) { throw new Error(took.why); }
      return took.line;
    }

    /*
      THE RAID. The cart is with its driver, so the raider stands near the
      driver, and the cart is still on the road with that driver. A driver
      who left the world left the cart where their character stands, and it
      is raided there until they come back (#4677; Patrick, 26 Oct 2026), so
      whether the driver is in the world is not asked. Every take asks all of
      it again.
    */
    function raidable(actorId, driverId) {
      var cart = TRADE_CARTS.cartOfDriver(reg.state, H.partyOf(driverId));
      if (!cart) { throw new Error('They are not driving a cart.'); }
      if ((Number(driverId) >>> 0) === (Number(actorId) >>> 0)) { throw new Error('You cannot raid your own cart.'); }
      if (!within(actorId, driverId, RAID_REACH)) { throw new Error('Get closer to the cart first.'); }
      return cart;
    }

    /*
      WHICH NOTICE THIS IS, for the relay, which says nothing at or below a
      number it was already told in a stream (#8797). The register's own count
      cannot number it: a wipe starts it again at 0, and an older register put
      back uses the same numbers a second time (#11120). A take's receipt can.
      It names the server run that made it, and a register is only ever
      changed for another between runs, and its n only goes up within a run,
      through a gamemode reload too (receipt above). It stays with the take,
      so asking again after a restart, or from a copy put back, is the same
      notice. A take from before #11120 has a receipt with no "take" in it,
      and keeps the name and number the relay may already know it by.
    */
    function noticeOf(cart, seq) {
      var out = reg.state.holds[cart].outs.filter(function (o) { return o.seq === seq; })[0];
      var made = /^cart-credit:take:(.+):([0-9]+)$/.exec(out.receipt);
      return made ? { stream: 'cart-raid:' + cart + ':' + made[1], seq: Number(made[2]) } : { stream: 'cart-raid:' + cart, seq: seq };
    }

    // The relay remembers accepted notices by stream and sequence (#8797).
    // Send oldest first, one take per notice, so a new raid cannot change the
    // key of a notice whose reply was lost. Never step over a pending take.
    var noticesOut = Object.create(null);
    async function tellDriver(driverId, cart, live) {
      if (noticesOut[cart] || !online(driverId)) { return ''; }
      noticesOut[cart] = true;
      var last = '';
      try {
        while (online(driverId)) {
          var driver = H.partyOf(driverId);
          var take = reg.ships.raidNotice(reg.state, cart, driver);
          if (!take) { break; }
          var text = take.docked
            ? 'Somebody took ' + take.count + ' ' + H.itemName(take.entry) + ' from your cart on the road.'
            : live && live.seq === take.seq
              ? 'Somebody takes ' + take.count + ' ' + H.itemName(take.entry) + ' from your cart.'
              : TRADE_CARTS.awayLine(reg, cart, [take], H.itemName);
          var result = await sayTargeted(driverId, text, noticeOf(cart, take.seq));
          if (result !== 'accepted') { break; }
          // The same take and recipient still identify the notice if the
          // cart docked while the relay was writing.
          act('confirmRaidNotice')(cart, driver, take.seq);
          last = text;
        }
      } catch (eTold) {
        clog('could not confirm what a driver was told:', (eTold && eTold.message) || eTold);
      } finally {
        delete noticesOut[cart];
      }
      return last;
    }

    function raidWord(w, actorId) {
      var s = sessions[actorId];
      var cart = raidable(actorId, s.driver);
      if (cart !== s.cart) { throw new Error('That is not the cart you were at.'); }
      var took = handOut(actorId, cart, w.line, w.count, 'taken');
      (s.taken = s.taken || []).push(took.entry.count + ' ' + H.itemName(took.entry));
      if (online(s.driver)) {
        tellDriver(s.driver, cart, took);
        clog('a cart on the road was raided');
      } else {
        clog('a cart was raided where its driver left it');
      }
      return 'Taken.';
    }

    function staffWord(w, actorId, profileId) {
      if (w.verb === 'draft') {
        drafts[profileId] = TRADE_DOCK.editDraft(TRADE_CARGO, reg.routes, drafts[profileId] || null, w.edit, crateOf(actorId), TRADE_CARTS.WORDS);
        return 'The draft changed. Nothing is in force until you confirm.';
      }
      if (w.verb === 'confirm') {
        if (w.base !== TRADE_DOCK.baseOf(reg.routes)) { throw new Error('The list in force changed since. Look again before you confirm.'); }
        if (!drafts[profileId]) { throw new Error('There is no draft to confirm.'); }
        if(!w.reason)throw new Error('Give a reason to confirm the draft.');
        if (!commit(TRADE_CARGO.adoptRoutes(reg, drafts[profileId]))) { throw new Error('The carts\' book could not be written, so nothing changed.'); }
        drafts[profileId] = null;
        var c = TRADE_CARGO.countsOf(reg);
        clog('staff confirmed the cart stops:', c.ports, 'stop(s),', c.routes, 'road(s), reason: '+w.reason);
        if(g.__thornswoodStaff&&g.__thornswoodStaff.record)g.__thornswoodStaff.record('cartroads',profileId,H.nameOf(H.partyOf(actorId))||'staff',0,'cart roads',w.reason,0);
        return 'Confirmed. The new list is in force.';
      }
      if (w.verb === 'add') {
        if (!reg.routes.ports.some(function (p) { return p.key === w.stop; })) { throw new Error('No stop ' + w.stop + ' in force.'); }
        var k = 1;
        while (reg.state.holds['cart-' + k]) { k++; }
        act('open')('cart-' + k, w.stop);
        clog('staff put a cart at a stop:', Object.keys(reg.state.holds).length, 'cart(s) in all');
        return 'A cart is at the stop.';
      }
      if (w.verb === 'bring') {
        var h = reg.state.holds[w.cart];
        if (!h || !h.sailing) { throw new Error('That cart is not on the road.'); }
        act('pullIn')(w.cart, Date.now(), null);
        roadClockTick();
        clog('staff brought a cart in at', h.sailing.to);
        return 'The cart is in at its stop.';
      }
      return '';
    }

    /* The panel's words (game\ui\thornswood-ship.js and Raid cart on P). Answers a line for the chat, or ''. */
    function command(parts, actorId, profileId) {
      // A load names its item by the word the view gave it (#6245).
      if (Array.isArray(parts) && String(parts[1] || '').toLowerCase() === 'load') {
        parts = parts.slice(); parts[3] = hexOfWord(parts[3]);
      }
      var w = TRADE_CARTS.parse(parts);
      if (w.why) { return w.why; }
      var said = '';
      if (w.verb === 'close') { shut(actorId); return ''; }
      if (w.verb === 'staff' || w.verb === 'draft' || w.verb === 'confirm' || w.verb === 'add' || w.verb === 'bring') {
        if (!hook('__thornswoodIsStaff', profileId)) { return 'Only staff keep the cart stops and roads.'; }
        try { said = staffWord(w, actorId, profileId); } catch (eStaff) { said = String((eStaff && eStaff.message) || eStaff); }
        sessions[actorId] = { mode: 'staff', at: Date.now() };
        pushStaff(actorId, profileId, said);
        return '';
      }
      if (w.verb === 'raid') {
        var cart = '';
        try { cart = raidable(actorId, w.driver); } catch (eRaid) { return String((eRaid && eRaid.message) || eRaid); }
        sessions[actorId] = { mode: 'raid', cart: cart, driver: w.driver, at: Date.now() };
        pushRaid(actorId, '');
        return '';
      }
      var s = sessions[actorId];
      if (w.verb === 'take') {
        if (!s || s.mode !== 'raid' || Date.now() - s.at > SESSION_MS) { shut(actorId); return 'Open the cart from Raid cart beside its driver first.'; }
        s.at = Date.now();
        try { said = raidWord(w, actorId); } catch (eTake) { said = String((eTake && eTake.message) || eTake); }
        pushRaid(actorId, said);
        return '';
      }
      if (!s || s.mode !== 'stop' || Date.now() - s.at > SESSION_MS || !within(actorId, s.ref, NEAR)) {
        shut(actorId);
        return 'Stand at the cart stop and press its crate.';
      }
      s.at = Date.now();
      try { said = stopWord(w, actorId); } catch (eStop) { said = String((eStop && eStop.message) || eStop); }
      pushStop(actorId, profileId, said);
      return '';
    }

    /*
      E on anything (mp.onActivate), asked after the ships' dock. A stop's
      crate opens the stop and answers true, so the container never opens. Any
      other container a staff member opens is remembered for a minute, for the
      staff panel's stop and crate edits, and the press goes on.
    */
    function activated(refrId, actorId, baseDesc) {
      var desc = '';
      try { desc = mp.getDescFromId(refrId); } catch (e) { desc = ''; }
      var stop = TRADE_DOCK.portOfCrate(reg.routes, desc);
      var pid = H.profileOf(actorId);
      if (!stop) {
        if (desc && hook('__thornswoodIsStaff', pid) && typeof kindIsContainer === 'function' && kindIsContainer(baseDesc)) {
          try {
            crateSeen[actorId] = { desc: desc, world: mp.get(refrId, 'worldOrCellDesc'), pos: mp.get(refrId, 'pos').slice(0, 3), at: Date.now() };
          } catch (eSeen) { }
        }
        return false;
      }
      sessions[actorId] = { mode: 'stop', stop: stop, ref: refrId, at: Date.now() };
      pushStop(actorId, pid, '');
      return true;
    }

    g.__thornswoodTradeCarts = {
      counts: function () { return TRADE_CARGO.countsOf(reg); },
      routes: function () { return copy(reg.routes); },
      aboard: function (id) { return reg.ships.aboard(reg.state, id); },
      // Whether this character is driving a cart, for Raid cart under Near you on P.
      // The P panel asks it for every pair near each other each pass, with the
      // profile id the near list holds, so it reads nothing of the engine (#5431).
      driving: function (actorId, profileId) {
        return !!TRADE_CARTS.cartOfDriver(reg.state, { actor: Number(actorId) >>> 0, profile: Number(profileId) || 0 });
      },
      /*
        The carts left on the road near this character, for Carts left on the
        road on P (#4677): each journey whose driver is not in the world and
        whose character stands within a raid's reach. [{ id, name, to }], id
        the driver's actor in hex, the word Raid cart sends, name the driver
        as this character knows them: Stranger until they are friends.
      */
      leftNear: function (actorId) {
        var me = Number(actorId) >>> 0;
        return TRADE_CARTS.journeys(reg).filter(function (j) {
          return j.driver.actor !== me && !online(j.driver.actor) && within(me, j.driver.actor, RAID_REACH);
        }).map(function (j) {
          return { id: (j.driver.actor >>> 0).toString(16), name: H.seenBy(me, j.driver) || 'somebody', to: j.to };
        });
      },
      /*
        A driver in the world is told of the takes from their cart they have
        not been told of: on the first pass that finds them back, what went
        while they were away (#4677). Answers what was said, or ''.
      */
      back: function (actorId, profileId) {
        var driver = { actor: Number(actorId) >>> 0, profile: Number(profileId) || 0 };
        var cart = Object.keys(reg.state.holds).find(function (id) {
          return !noticesOut[id] && reg.ships.raidNotice(reg.state, id, driver);
        });
        return cart ? tellDriver(driver.actor, cart, null) : '';
      },
      // Everybody driving a cart now, as "actor:profile" -> true, worked out
      // once a pass for every Near you list instead of once a pair (#5283).
      drivers: function () {
        var out = {}, holds = (reg.state && reg.state.holds) || {};
        for (var id in holds) {
          if (!Object.prototype.hasOwnProperty.call(holds, id)) { continue; }
          var d = holds[id] && holds[id].sailing && holds[id].sailing.driver;
          if (d && d.actor && d.profile) { out[(Number(d.actor) >>> 0) + ':' + Number(d.profile)] = true; }
        }
        return out;
      },
      open: act('open'), load: act('load'), depart: act('depart'), pullIn: act('pullIn'),
      begin: act('begin'), finish: act('finish'), undo: act('undo'),
      activated: activated, command: command,
      // Whether a container is one of these crates, so nobody claims it as storage (#7471).
      isCrate: function (desc) { return !!TRADE_DOCK.portOfCrate(reg.routes, String(desc || '')); }
    };
  }
})();
// ==== end thornswood trade carts ====




