// test-party-markers.js
//
// Your party: the name in green, the marker on the map, the arrow on the strip.
//
// Patrick, 22 September, asked the party menu to let people "see their name tag
// colour, see them on the map and compass". Those three did not ship with the
// rest of the party work and had their own entry, because none of them is
// something a browser overlay can draw: a name tag is the client's own text,
// and the compass and map belong to the game.
//
// HOW EACH IS DONE is what this file pins down:
//
//   the name   skymp5-client draws it with createText and then hands the id
//              straight back out. SweetTaffyNicknamesService writes every one
//              into sp.storage.idTextNickname keyed BY FORM ID, which is the
//              same key the server's party list carries. setTextColor takes
//              the id. No client change at all.
//   the map    MapMarker is STAT 0x00000010 in Skyrim.esm, read out of the
//              file. One per member, named, added with fast travel off, moved
//              to wherever the server last said they were.
//   the compass  Skyrim's own, through setCompassDots in our engine (#9816):
//              a dot per member, turned by the camera. The strip under it is
//              ours, off the voice feed, which is fifteen times fresher than
//              the server's own party push, and says who and how far.
//
// The bearing maths is the half that is easy to get silently wrong: it only
// shows up once somebody turns away from north. So it is RUN here rather than
// read.
//
// Read only.
const REPO_DIR = require('path').join(__dirname, '..', '..'); // this harness is in game\tests\, the repository is two folders up
const fs = require('fs');
const path = require('path');
const standInEngine = require('../../tests/stand-in-engine');
const SRC = process.env.GM || path.join(REPO_DIR, 'game', 'gamemode.js');
const CR = String.fromCharCode(13);
function read(...bits) {
  return fs.readFileSync(path.join(REPO_DIR, ...bits), 'utf8').split(CR).join('');
}
const src = fs.readFileSync(SRC, 'utf8').split(CR).join('');
const front = read('game', 'plugins', 'thornswood-front.js');
const page = read('game', 'ui', 'thornswood-party.js');
const voice = read('game', 'ui', 'thornswood-voice.js');

let pass = 0, fail = 0;
function yes(what, cond) {
  if (cond) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what); }
}
function code(s) {
  return s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
}

// --------------------------------------------- the server sends the party
{
  const social = src.slice(src.indexOf('// ==== thornswood social:'),
                           src.indexOf('// ==== end thornswood social ===='));
  yes('the social block is in the gamemode', !!social);

  const g = {};
  const store = {};
  const clock = { now: 1700000000000 };
  const mp = standInEngine({
    makeProperty: function () { },
    get: function (id, key) {
      if (id === 0 && key === 'onlinePlayers') {
        return Object.keys(store).filter(k => store[k].here).map(Number);
      }
      const r = store[id];
      if (!r) { return undefined; }
      if (key === 'profileId') { return r.pid; }
      if (key === 'appearance') { return { name: r.name }; }
      if (key === 'worldOrCellDesc') { return r.cell; }
      if (key === 'pos') { return r.pos; }
      if (key === 'inventory') { return { entries: [] }; }
      return r[key];
    },
    set: function (id, key, v) { if (!store[id]) { store[id] = {}; } store[id][key] = v; }
  });
  new Function(
    'globalThis', 'mp', 'Date', 'console', 'setInterval', 'clearInterval',
    'guard', 'say', 'notify', 'Math', 'Number', 'String', 'Object', 'Array',
    'JSON', 'isFinite', 'parseInt', 'WORLDSPACES', social)(
    g, mp, { now: () => clock.now }, { log: () => { } },
    () => 0, () => { }, (n, f) => f, () => { }, () => { },
    Math, Number, String, Object, Array, JSON, isFinite, parseInt, new Set());
  const soc = g.__thornswoodSocial;

  function person(id, name, pid, cell, pos) {
    store[id] = { here: true, pid: pid, name: name, cell: cell, pos: pos };
    return id;
  }
  const A = person(0xff000001, 'Bjorn', 101, 'town:X.esm', [0, 0, 0]);
  const B = person(0xff000002, 'Sera', 102, 'far:X.esm', [90000, 5000, 0]);
  const C = person(0xff000003, 'Stranger', 103, 'town:X.esm', [100, 0, 0]);

  soc.partyTick();
  yes('somebody with no party is sent an empty list',
      (store[A][soc.PARTY_PROPERTY] || { m: null }).m.length === 0);

  soc.joinParty(101, 102);
  soc.partyTick();
  const mineA = store[A][soc.PARTY_PROPERTY].m;

  /*
    THE WHOLE POINT OF THIS LIST, and the reason thornswoodNear could not be
    used: near is everybody within 2,600 units in the same cell, and a party
    marker is for somebody who is somewhere else.
  */
  yes('a party member two holds away is still on the list', mineA.length === 1);
  yes('with the form id the client needs to find their name tag',
      mineA[0].a === (0xff000002).toString(16));
  yes('the party row has the exact profile id for the voice coordinates even when named Stranger', mineA[0].id === 102);
  // #7476: a name shows as Stranger until you are friends.
  yes('a name the marker can be called, Stranger while they are no friend', mineA[0].n === 'Stranger');
  yes('and where they actually are', mineA[0].p[0] === 90000);

  yes('you are not your own marker', !mineA.some(r => r.a === A.toString(16)));
  yes('and somebody who is not in your party is not on it',
      !mineA.some(r => r.a === C.toString(16)));
  yes('a stranger gets an empty list of their own',
      (store[C][soc.PARTY_PROPERTY] || { m: null }).m.length === 0);

  soc.addFriend(A, B);
  soc.partyTick();
  yes('their name, once they are your friend',
      store[A][soc.PARTY_PROPERTY].m[0].n === 'Sera');

  // Nothing is written when nothing moved: this runs on a tick.
  const was = store[A][soc.PARTY_PROPERTY].at;
  soc.partyTick();
  yes('a party that has not moved is not written again',
      store[A][soc.PARTY_PROPERTY].at === was);
  store[B].pos = [90000, 90000, 0];
  clock.now += 2000;
  soc.partyTick();
  yes('and one that has, is', store[A][soc.PARTY_PROPERTY].at !== was);

  soc.leaveParty(102);
  soc.partyTick();
  yes('leaving empties the list', store[A][soc.PARTY_PROPERTY].m.length === 0);
}

// ------------------------------------------------- the name tag colour
{
  const c = code(front);
  yes('the plugin reads the client\'s own table of name tags',
      /sp\.storage\['idTextNickname'\]/.test(c));
  // Run, not read, in game\tests\test-2474-heads.js: a tag remade after you look
  // away is coloured too, which the per-person flag here once missed.
  yes('and colours by the id it finds there',
      /party: PARTY_COLOUR/.test(c) && /sp\.setTextColor\(textId, TAG_COLOURS\[colour\]\)/.test(c));

  /*
    PUTTING IT BACK IS THE HALF THAT MATTERS. A colour that is never removed
    leaves the last party you were in green for the rest of the session, after
    which the colour means nothing at all.
  */
  yes('and puts it back when they leave', /plain: PLAIN_COLOUR/.test(c) &&
      /const colour = \(hideAll \|\| tagHide\[hex\]\) \? 'hidden' : \(tagParty\[hex\] \? 'party' : 'plain'\);/.test(c));
  yes('the plain colour is the one the client itself uses',
      /PLAIN_COLOUR = \[1, 1, 1, 0\.8\]/.test(c));
  yes('the table is read fresh each pass, because a tag is remade on sight',
      /function nameTags\(\)/.test(c) && !/nameTagsCache/.test(c));
}

// ----------------------------------------------------------- the map marker
{
  const c = code(front);
  yes('the map marker base is the measured one, STAT 0x10 in Skyrim.esm',
      /MAP_MARKER_BASE = 0x00000010/.test(c));
  yes('one is placed per member and named after them',
      /placeAtMe\(base, 1, false, false\)/.test(c) && /setDisplayName\(name, true\)/.test(c));
  yes('added to the map with fast travel OFF', /addToMap\(false\)/.test(c));
  yes('not persistent, so it cannot outlive the session',
      /placeAtMe\(base, 1, false, false\)/.test(c));
  yes('moved to where the server said they were', /ref\.setPosition\(/.test(c));
  yes('and taken back out when they leave',
      /function dropMarker/.test(c) && /ref\.disable\(false\)/.test(c) && /ref\.delete\(\)/.test(c));
}

// ------------------------------------------------- the dots on the compass
{
  const from = front.indexOf('  const DOT_INDOORS = 0x9fcf92;');
  const to = front.indexOf('  /*', from);
  yes('the party dots were found', from >= 0 && to > from);
  const SERA = 0xff000816, BJORN = 0xff000900;
  const refs = {};
  let party = [], indoors = false, here = '3c:Skyrim.esm', cell = true;
  let ticks = [], sent = [];
  function start(withCall, hidden) {
    ticks = []; sent = [];
    const sp = {
      on: function (event, f) { if (event === 'update') { ticks.push(f); } },
      Game: { getPlayer: function () {
        return { getParentCell: function () { return cell ? { isInterior: function () { return indoors; } } : null; } };
      } }
    };
    if (withCall) { sp.setCompassDots = function (d) { sent.push(d); }; }
    new Function('sp', 'guard', 'partyList', 'localRef', 'questWorld', 'PARTY_STRIP', front.slice(from, to))(
      sp, function (n, f) { return f; }, function () { return party; },
      function (id) { return refs[id] || null; }, function () { return here; }, !hidden);
  }
  function standing(x, y, drawn) {
    return { is3DLoaded: function () { return drawn; }, getPositionX: function () { return x; }, getPositionY: function () { return y; } };
  }
  const frame = function () { ticks[0](); return sent[sent.length - 1]; };

  start(true);
  yes('the dots are looked at every frame, with nothing kept from before', ticks.length === 1 && JSON.stringify(frame()) === '[]');
  frame();
  yes('and nobody in a party costs one call, not one a frame', sent.length === 1);

  party = [{ a: SERA.toString(16), p: [90000, 5000, 0], c: '3c:Skyrim.esm' }];
  yes('a member too far to be drawn is where the server said, in the outdoor gold',
      JSON.stringify(frame()) === JSON.stringify([{ x: 90000, y: 5000, color: 0xe9d19b }]));
  frame();
  yes('and is not sent again while they stand still', sent.length === 2);
  refs[SERA] = standing(89950.4, 5010.6, true);
  yes('one the game draws is where it draws them',
      JSON.stringify(frame()) === JSON.stringify([{ x: 89950, y: 5011, color: 0xe9d19b }]));
  refs[SERA] = standing(1, 2, false);
  yes('and not where a body the game stopped drawing was left', frame()[0].x === 90000);

  party.push({ a: BJORN.toString(16), p: [10, 20, 0], c: '138d0:Skyrim.esm' });
  yes('somebody in another place has no dot, and the others keep theirs', frame().length === 1 && frame()[0].x === 90000);
  indoors = true; here = '138D0:Skyrim.esm';
  yes('the same room indoors is the strip\'s green',
      JSON.stringify(frame()) === JSON.stringify([{ x: 10, y: 20, color: 0x9fcf92 }]));
  cell = false;
  yes('between two places there is no dot', frame().length === 0);
  cell = true; frame();
  party = [];
  yes('leaving the party takes them off', frame().length === 0);

  start(true, true);
  party = [{ a: SERA.toString(16), p: [1, 2, 0], c: here }];
  yes('Compass markers off hides them', frame().length === 0);

  start(false);
  ticks[0]();
  yes('an engine without the call is left alone', sent.length === 0);
}

// --------------------------------------------------------------- the strip
{
  yes('the voice page hands its position feed out', /who: function \(\) \{ return lastWho; \}/.test(voice));
  yes('the strip is drawn by the party page', /ts-party-strip/.test(page));
  yes('and it is fed by the plugin', /setWhere: function \(list, indoors\)/.test(page) &&
      /thornswoodParty\.setWhere/.test(front));
  yes('nothing is drawn for somebody with no party', /if \(!where\.length \|\| !stripShown\(\)\) \{ stripEl\.style\.display = 'none'/.test(page));

  // #531: the strip wears the party window's look, not the To Do List web
  // page's greys and brass it kept when the windows were restyled on 24 Sep.
  const sa = page.indexOf('var STRIP_CSS');
  const sb = page.indexOf('function ensureStrip');
  const strip = sa >= 0 && sb > sa ? page.slice(sa, sb) : '';
  yes('the strip\'s code was found', strip.length > 0);
  yes('the strip uses the window\'s Palatino', /font-family:"Palatino Linotype",Palatino,Georgia,serif/.test(strip) && !/font-family:Georgia,serif/.test(strip));
  yes('the strip\'s text is the window\'s parchment', /color:var\(--text,#d9cfb4\)/.test(strip));
  yes('the same room is the window\'s green and anywhere else its gold',
      /inside \? 'var\(--ok,#9fcf92\)' : 'var\(--acc,#e9d19b\)'/.test(strip) && /color:#e9d19b">' \+ name/.test(strip));
  yes('none of the old web page colours is left on the strip',
      !/#8fb85e|#d9ab52|#98a2ae|#e9e7e1/i.test(strip));

  /*
    THE BEARING, RUN RATHER THAN READ.

    Skyrim's facing is degrees clockwise from NORTH and north is +Y, so
    somebody due north of you is atan2(0, +d) = 0 and somebody due east is
    atan2(+d, 0) = 90. Getting this wrong points every arrow the wrong way and
    only shows up once the person turns away from north, which is exactly the
    kind of thing that ships.
  */
  const arrows = /var ARROWS = \[([\s\S]*?)\];/.exec(page);
  const arrowFor = /function arrowFor\(bearing\) \{[\s\S]*?\n  \}/.exec(page);
  yes('the strip has an arrow for every eighth of the rose', !!arrows && !!arrowFor);

  if (arrows && arrowFor) {
    const f = new Function('Math',
      'var ARROWS = [' + arrows[1] + '];\n' + arrowFor[0] + '\nreturn arrowFor;')(Math);
    const N = '↑', E = '→', S = '↓', W = '←';
    yes('straight ahead points up', f(0) === N);
    yes('to your right points right', f(90) === E);
    yes('behind you points down', f(180) === S);
    yes('to your left points left', f(270) === W && f(-90) === W);
    yes('and it wraps rather than falling off the end',
        f(360) === N && f(720) === N && f(-360) === N);

    // The bearing itself, with the same maths the page uses.
    function bearing(dx, dy, facing) {
      return (Math.atan2(dx, dy) * 180 / Math.PI) - facing;
    }
    yes('somebody due north of a person facing north is straight ahead',
        f(bearing(0, 1000, 0)) === N);
    yes('somebody due east of a person facing north is to their right',
        f(bearing(1000, 0, 0)) === E);
    /*
      AND THE ONE THAT ONLY BREAKS ONCE SOMEBODY TURNS. Face east, and the
      person who was on your right is now straight ahead.
    */
    yes('and once you turn to face them, they are straight ahead',
        f(bearing(1000, 0, 90)) === N);
    yes('turning your back on somebody puts them behind you',
        f(bearing(0, 1000, 180)) === S);
  }

  yes('the strip selects coordinates by profile rather than display name', /byProfile\[row\.id\]/.test(strip) && !/byProfile\[pid\]\.name/.test(strip));
  /*
    #9542: a position means something only inside its own cell or
    worldspace. In Ysgramor's Tomb the strip took the tomb's numbers from the
    world outside and said 2 km. Somebody in another place is told apart
    before any distance or arrow is worked out, and says so in words.
  */
  const other = strip.indexOf("if (String(them.cell) !== String(mine.cell)) {");
  const dist = strip.indexOf('var dx = them.pos[0] - mine.pos[0];');
  yes('the same room and somewhere else are told apart',
      other >= 0 && dist > other);
  yes('somebody in another place gets no distance and no arrow',
      other >= 0 && /elsewhere<\/span><\/span>'\);\s*continue;/.test(strip.slice(other, dist)) &&
      !/arrowFor|reads|metres/.test(strip.slice(other, dist).replace(/\/\*[\s\S]*?\*\//g, '')));
  // #4474: and in words, not by colour alone.
  yes('the same room says so in words beside the distance, not only in green',
      /reads \+ \(inside \? ', same room' : ''\) \+ '<\/span>'/.test(page));
  yes('and the strip says how far, in something a person reads',
      /' km'/.test(page) && /' m'/.test(page));
  yes('it uses the same seventy units to the metre the voice page does',
      /UNITS_PER_METRE = 70/.test(page) && /UNITS_PER_METRE = 70/.test(voice));

  // And the panel stopped saying these were missing.
  // The panel explains nothing (the approved screens): what it draws is the answer.
  yes('the panel carries no note about the strip', !/Not yet|Finding each other|rather than Skyrim/.test(page));
}

console.log('');
console.log(pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
