// ==== thornswood rituals ====
/*
  TWO RITUALS THAT TAKE THREE MAGES (#10548). docs/systems/magic.md, "Two
  rituals", is the page.

  Patrick, 27 Dec 2026, page answer A: three mages stand in a circle and spend
  filled soul gems for two minutes. The Circle of Mending cures disease and
  closes wounds for everybody inside. The Warding keeps summons and raised dead
  out of one building for a day. Each works once a day, and fails when a mage
  leaves the circle.

  BEGUN BY A BUTTON. The Rituals page of Spells and recipes in the Esc menu
  sends /ritual begin <which>, never typed. Every mage near who could take part
  is asked with the prompt a party invite uses, and the first two who accept
  make three. The circle is the ground around the middle of where the three
  then stand. Each gives one filled soul gem as it begins, the smallest they
  carry; a ritual that breaks gives none back.

  FOR TWO MINUTES each of the three stays inside it, on their feet. One who
  steps out, falls or goes offline breaks it for all of them. Speaking and
  casting do not. Only a finished ritual counts for the day: 24 hours from
  its end, for each mage and each ritual by itself.

  THE CIRCLE OF MENDING reaches everybody inside when it closes, mages too:
  injury-and-disease.ts mend().

  THE WARDING is held in one building, a room the door table names, never a
  public dungeon or the room new characters are made in (nobodysPlace in
  property.ts). For the day after, in there: a summoning cast brings nothing,
  a summon that stands or is led there goes (summons.ts asks warded), and a
  body a spell raises is laid back down (college.ts). Kept in
  private/rituals.json, so a restart keeps it.
*/
(function () {
  'use strict';
  var g = globalThis;

  var MAGES = 3;
  var LASTS_MS = 2 * 60 * 1000;
  var DAY_MS = 24 * 60 * 60 * 1000;
  // The circle: about 7 metres to each side, 64 units to 91 centimetres.
  var RADIUS = 512;
  // How near a mage stands to be asked, and to be there when it begins.
  var ASK_REACH = 1024;
  // Who is told in words that a ritual goes on.
  var SEEN_REACH = 3000;
  var FILE = 'rituals.json';
  var DAY_PROPERTY = 'thornswoodRituals';

  var RITUALS = {
    mending: { name: 'the Circle of Mending', does: 'Cures disease and closes wounds for everybody inside.' },
    warding: { name: 'the Warding', does: 'Keeps summons and raised dead out of one building for a day.' }
  };
  var ORDER = ['mending', 'warding'];

  try {
    // When this character last finished each: { mending: ms, warding: ms }.
    mp.makeProperty(DAY_PROPERTY, {
      isVisibleByOwner: false, isVisibleByNeighbors: false, updateOwner: '', updateNeighbor: ''
    });
  } catch (e) { /* already made by a previous load */ }

  // Circles being gathered or held: { kind, leader, mages, at, ends, cell, centre, building }.
  // Kept through a gamemode reload; a restart sends everybody home and ends them.
  var circles = g.__thornswoodRitualCircles || [];
  g.__thornswoodRitualCircles = circles;

  function rlog() { console.log('[rituals] ' + Array.prototype.slice.call(arguments).join(' ')); }
  function hex(n) { return (Number(n) >>> 0).toString(16); }
  function own(o, k) { return Object.prototype.hasOwnProperty.call(o, k); }
  function tell(actorId, line) { say(actorId, line); }
  function capital(words) { return words.charAt(0).toUpperCase() + words.slice(1); }

  // ------------------------------------------------------------ the wards --
  function wardFile() {
    var set = mp.getServerSettings();
    return String(set && set.privDir || 'private').replace(/[\\/]+$/, '') + '/' + FILE;
  }
  // building -> until (ms). A file that cannot be read stops new wards, so what
  // it holds is never written over.
  var wards = {}, readable = true;
  (function load() {
    var raw = null;
    try { raw = require('fs').readFileSync(wardFile(), 'utf8'); }
    catch (e) {
      if (!e || e.code !== 'ENOENT') { readable = false; rlog('could not read', wardFile() + ', so no Warding can be raised until it is fixed:', e); }
      return;
    }
    try {
      var doc = JSON.parse(raw);
      if (doc.version !== 1 || !doc.wards || !Object.keys(doc.wards).every(function (b) { return Number.isSafeInteger(doc.wards[b]); })) {
        throw new Error('not a version 1 list of wards');
      }
      wards = doc.wards;
    } catch (e2) { readable = false; rlog(wardFile(), 'is refused, so no Warding can be raised until it is fixed:', e2 && e2.message); }
  })();
  function raise(building, until) {
    var next = {}, now = Date.now();
    Object.keys(wards).forEach(function (b) { if (wards[b] > now) { next[b] = wards[b]; } });
    next[building] = until;
    require('fs').mkdirSync(wardFile().replace(/\/[^\/]*$/, ''), { recursive: true });
    mp.writeFileWhole(wardFile(), JSON.stringify({ version: 1, wards: next }));
    wards = next;
  }
  /** When the Warding over this place ends, or 0 when none holds. */
  function warded(cell) {
    var until = own(wards, String(cell)) ? wards[cell] : 0;
    return until > Date.now() ? until : 0;
  }
  function wardedAt(actorId) {
    return warded(mp.get(actorId, 'worldOrCellDesc'));
  }

  /*
    THE RAISED DEAD. A spell raises a body in the games that see it and the
    server goes on holding it dead, so a body raised before the Warding was
    held is remembered (college.ts tells of each) and laid down when one is.
  */
  var raised = g.__thornswoodRitualRaised || new Set();
  g.__thornswoodRitualRaised = raised;
  function noteRaised(bodyId) { raised.add(bodyId); }
  function layRaisedDown() {
    raised.forEach(function (id) {
      var dead = false;
      try { dead = mp.get(id, 'isDead') === true; } catch (e) { dead = false; /* the world no longer has it */ }
      if (!dead) { raised.delete(id); return; }
      if (!wardedAt(id)) { return; }
      raised.delete(id);
      mp.set(id, g.__thornswoodCollege.LAYDOWN_PROPERTY, { at: Date.now() });
      rlog('laid down', hex(id), 'in a warded building');
    });
  }

  // ------------------------------------------------------------- the mages --
  function place(actorId) {
    var at = mp.get(actorId, 'locationalData');
    return { cell: String(at.cellOrWorldDesc), pos: at.pos };
  }
  function apart(a, b) { return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]); }
  function online() { return mp.get(0, 'onlinePlayers') || []; }
  function near(cell, pos, reach) {
    return online().filter(function (id) {
      var at = place(id);
      return at.cell === cell && apart(at.pos, pos) <= reach;
    });
  }
  function isMage(actorId) { return g.__thornswoodCharacter.stateOf(actorId).prof === 'mage'; }
  function onTheirFeet(actorId) {
    return mp.get(actorId, 'isDead') !== true && !g.__thornswoodHurt.read(actorId).down;
  }
  function circleOf(actorId) {
    return circles.find(function (c) { return c.mages.indexOf(actorId) >= 0; }) || null;
  }
  /** When this mage may take part in it again, or 0 for now. */
  function readyAt(actorId, kind) {
    var last = mp.get(actorId, DAY_PROPERTY) || {};
    var at = (Number(last[kind]) || 0) + DAY_MS;
    return at > Date.now() ? at : 0;
  }

  /*
    A filled soul gem: one the engine keeps a soul in (soul on its entry), or
    whose own record is the filled one. Azura's Star and the Black Star are
    used again and again, so neither is ever given up here. Answers where the
    smallest one is in the pack, or -1.
  */
  function gemAt(entries) {
    var R = g.__thornswoodTomes.record, best = -1, least = 99;
    entries.forEach(function (e, i) {
      if (!(e.count > 0)) { return; }
      var res = R.lookup(e.baseId);
      if (!res || !res.record || String(res.record.type) !== 'SLGM' || /star/i.test(String(res.record.editorId || ''))) { return; }
      var held = R.field(res, 'SOUL');
      var soul = Number(e.soul) || (held && held.length ? held[0] : 0);
      if (soul > 0 && soul < least) { least = soul; best = i; }
    });
    return best;
  }
  function packOf(actorId) { return (mp.get(actorId, 'inventory') || {}).entries || []; }
  function spendGem(actorId) {
    var entries = packOf(actorId).map(function (e) { return Object.assign({}, e); });
    var i = gemAt(entries);
    entries[i].count -= 1;
    if (!entries[i].count) { entries.splice(i, 1); }
    mp.set(actorId, 'inventory', { entries: entries });
  }

  /** Why this character cannot take part, or ''. */
  function unfit(actorId, kind) {
    if (!isMage(actorId)) { return 'Only a mage can take part in a ritual.'; }
    if (!onTheirFeet(actorId)) { return 'You have to be on your feet.'; }
    if (circleOf(actorId)) { return 'You are already in a ritual.'; }
    var ready = readyAt(actorId, kind);
    if (ready) { return 'You can take part in ' + RITUALS[kind].name + ' again in ' + howLong(ready - Date.now()) + '.'; }
    if (gemAt(packOf(actorId)) < 0) { return 'You need a filled soul gem.'; }
    return '';
  }
  function howLong(ms) {
    var minutes = Math.max(1, Math.ceil(ms / 60000)), hours = Math.ceil(minutes / 60);
    if (minutes < 60) { return minutes + (minutes === 1 ? ' minute' : ' minutes'); }
    return hours + (hours === 1 ? ' hour' : ' hours');
  }

  /** Why the Warding cannot be held in this place, or ''. */
  function unwardable(cell) {
    if (!readable) { return 'The Warding is not running on this server. Tell staff with /helpme.'; }
    if (!own(BUILDING_NAME, cell)) { return 'The Warding is held inside a building.'; }
    if (g.__thornswoodProperty.nobodysPlace(cell)) { return 'The Warding does not hold in a place like this.'; }
    var until = warded(cell);
    return until ? 'This building is warded for another ' + howLong(until - Date.now()) + '.' : '';
  }

  // ------------------------------------------------------------ the circle --
  function redraw(actorId) {
    var C = g.__thornswoodCharacter;
    C.writeState(actorId, C.stateOf(actorId));
  }
  function drop(circle) {
    var at = circles.indexOf(circle);
    if (at >= 0) { circles.splice(at, 1); }
    circle.mages.filter(function (id) { return online().indexOf(id) >= 0; }).forEach(redraw);
  }

  function begin(actorId, kind) {
    var ritual = RITUALS[kind];
    var no = unfit(actorId, kind);
    if (no) { return no; }
    var at = place(actorId);
    if (kind === 'warding') {
      no = unwardable(at.cell);
      if (no) { return no; }
      if (circles.some(function (c) { return c.kind === kind && c.cell === at.cell; })) { return 'Others are holding it here already.'; }
    }
    var social = g.__thornswoodSocial;
    var able = near(at.cell, at.pos, ASK_REACH).filter(function (id) { return id !== actorId && !unfit(id, kind); });
    if (able.length < MAGES - 1) {
      return capital(ritual.name) + ' takes three mages. Two more have to stand near you, each with a filled soul gem and not in one of these today.';
    }
    var circle = { kind: kind, leader: actorId, mages: [actorId], at: Date.now(), ends: 0, cell: at.cell, centre: null };
    circles.push(circle);
    var asked = 0;
    able.forEach(function (id) {
      if (social.offer('ritual', actorId, id, ritual.name)) { return; }
      asked++;
      say(id, social.nameInLine(id, actorId, true) + ' asks you to join ' + ritual.name + '. Accept or refuse on the prompt.');
      social.push(id);
    });
    if (asked < MAGES - 1) { drop(circle); return 'Not enough of the mages near you can be asked right now.'; }
    redraw(actorId);
    return 'You begin ' + ritual.name + '. It needs two of the mages near you to accept in ' + Math.round(social.SOCIAL.offerFor / 1000) + ' seconds.';
  }

  /** The prompt's Accept (teleport.ts). Answers the line for whoever pressed it. */
  function accept(actorId, leaderId, about) {
    var circle = circles.find(function (c) { return c.leader === leaderId && !c.ends && RITUALS[c.kind].name === about; });
    if (!circle) { return 'That ritual has already begun or ended.'; }
    var no = unfit(actorId, circle.kind);
    if (no) { return no; }
    circle.mages.push(actorId);
    if (circle.mages.length < MAGES) {
      tell(leaderId, 'One mage has joined you. One more to go.');
      circle.mages.forEach(redraw);
      return 'You join. One more mage to go.';
    }
    close(circle);
    return '';
  }

  /** Three have joined: each is asked everything again, and it begins. */
  function close(circle) {
    var ritual = RITUALS[circle.kind];
    var spots = circle.mages.map(place);
    var centre = [0, 1, 2].map(function (i) { return spots.reduce(function (sum, s) { return sum + s.pos[i]; }, 0) / spots.length; });
    var no = '';
    if (!spots.every(function (s) { return s.cell === circle.cell && apart(s.pos, centre) <= RADIUS; })) {
      no = 'The three of you have to stand closer together.';
    } else if (!circle.mages.every(onTheirFeet)) {
      no = 'One of you is not on their feet.';
    } else if (!circle.mages.every(function (id) { return gemAt(packOf(id)) >= 0; })) {
      no = 'One of you no longer has a filled soul gem.';
    }
    if (no) {
      circle.mages.forEach(function (id) { tell(id, capital(ritual.name) + ' does not begin. ' + no); });
      drop(circle);
      return;
    }
    circle.mages.forEach(spendGem);
    circle.centre = centre;
    circle.ends = Date.now() + LASTS_MS;
    circle.mages.forEach(function (id) {
      tell(id, capital(ritual.name) + ' begins and takes one soul gem from each of you. Stay inside the circle for two minutes.');
      redraw(id);
    });
    near(circle.cell, centre, SEEN_REACH).forEach(function (id) {
      if (circle.mages.indexOf(id) < 0) { tell(id, 'Three mages stand in a circle and begin ' + ritual.name + '.'); }
    });
    rlog(ritual.name, 'begins in', circle.cell, 'by', circle.mages.map(auditPerson).join(', '));
  }

  function broken(circle, who, how) {
    var social = g.__thornswoodSocial;
    circle.mages.forEach(function (id) {
      if (online().indexOf(id) < 0) { return; }
      var name = id === who ? 'You' : social.nameInLine(id, who, true);
      tell(id, name + ' ' + how + '. ' + capital(RITUALS[circle.kind].name) + ' fails and the soul gems are spent.');
    });
    rlog(RITUALS[circle.kind].name, 'fails in', circle.cell + ':', hex(who), how);
    drop(circle);
  }

  function finish(circle) {
    var ritual = RITUALS[circle.kind], now = Date.now();
    if (circle.kind === 'warding') { raise(circle.cell, now + DAY_MS); }
    circle.mages.forEach(function (id) {
      var last = Object.assign({}, mp.get(id, DAY_PROPERTY));
      last[circle.kind] = now;
      mp.set(id, DAY_PROPERTY, last);
    });
    if (circle.kind === 'mending') {
      near(circle.cell, circle.centre, RADIUS).filter(function (id) { return mp.get(id, 'isDead') !== true; }).forEach(function (id) {
        tell(id, g.__thornswoodHurt.mend(id) || 'The Circle of Mending closes around you. You had nothing for it to heal.');
      });
    } else {
      near(circle.cell, circle.centre, SEEN_REACH).forEach(function (id) {
        tell(id, 'The Warding holds over this building for a day. Nothing summoned or raised from the dead can stay here.');
      });
      layRaisedDown();
    }
    rlog(ritual.name, 'is done in', circle.cell);
    drop(circle);
  }

  /** Why this mage breaks the circle now, or ''. */
  function leaves(circle, id) {
    if (online().indexOf(id) < 0) { return 'left the world'; }
    if (!onTheirFeet(id)) { return 'fell'; }
    var at = place(id);
    return at.cell === circle.cell && apart(at.pos, circle.centre) <= RADIUS ? '' : 'left the circle';
  }

  /** Once a second. */
  function tick() {
    var now = Date.now();
    circles.slice().forEach(function (circle) {
      if (!circle.ends) {
        if (now - circle.at <= g.__thornswoodSocial.SOCIAL.offerFor) { return; }
        circle.mages.forEach(function (id) {
          if (online().indexOf(id) >= 0) { tell(id, 'Too few mages answered, so ' + RITUALS[circle.kind].name + ' does not begin.'); }
        });
        drop(circle);
        return;
      }
      for (var i = 0; i < circle.mages.length; i++) {
        var how = leaves(circle, circle.mages[i]);
        if (how) { broken(circle, circle.mages[i], how); return; }
      }
      if (now >= circle.ends) { finish(circle); }
    });
    layRaisedDown();
  }

  // -------------------------------------------------------------- the page --
  /** The Rituals page of Spells and recipes, for a mage; null for anybody else. */
  function view(actorId, s) {
    if (!s || s.prof !== 'mage') { return null; }
    var circle = circleOf(actorId);
    var cell = String(mp.get(actorId, 'worldOrCellDesc') || '');
    return {
      rows: ORDER.map(function (kind) {
        return { id: kind, name: capital(RITUALS[kind].name), does: RITUALS[kind].does, ready: readyAt(actorId, kind) };
      }),
      circle: circle ? { name: capital(RITUALS[circle.kind].name), mages: circle.mages.length, ends: circle.ends } : null,
      ward: warded(cell)
    };
  }

  /* /ritual begin <which>, sent by that page's buttons; nobody types it. */
  function command(parts, actorId) {
    var kind = String(parts[2] || '');
    if (parts[1] !== 'begin' || !own(RITUALS, kind)) { return 'Rituals are under Spells and recipes in the Esc menu.'; }
    return begin(actorId, kind);
  }

  if (g.__thornswoodRitualTick) { clearInterval(g.__thornswoodRitualTick); }
  g.__thornswoodRitualTick = setInterval(guard('rituals tick', tick), 1000);

  g.__thornswoodRituals = { RITUALS: RITUALS, RADIUS: RADIUS, LASTS_MS: LASTS_MS, DAY_MS: DAY_MS,
    begin: begin, accept: accept, command: command, view: view, tick: tick,
    warded: warded, wardedAt: wardedAt, noteRaised: noteRaised, circleOf: circleOf };
})();
// ==== end thornswood rituals ====
