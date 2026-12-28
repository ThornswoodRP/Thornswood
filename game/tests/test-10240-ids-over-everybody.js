'use strict';
/*
  test-10240-ids-over-everybody.js

      node game/tests/test-10240-ids-over-everybody.js

  #10240. The number under the name over a head is how somebody is reported,
  a stranger above all: their name is not shown, so the number is all there
  is to give. Each piece of the way it takes had a check of its own over
  hand-written rows, and none put two people in one world, so nothing said
  that a stranger's number is on the screen.

  This runs that way whole: all of game/gamemode.js over the stand-in server
  with Brenna, her friend Corvin and Dagny, whom she has never met, standing
  together; the script the engine sends Brenna's game with the list of who is
  near (nearScript, as the property holds it); and the front plugin's own
  name tag code, drawing over the names the client drew.

    A  Corvin's name and Dagny's "Stranger" both have that person's own
       number under them, in the colour of a number and not a hidden one.
    B  the same after Dagny takes Brenna as a friend, and after both games
       have gone and come back.
    C  the number under a stranger is the one a report names: /report with
       it reaches staff as a report about Dagny.
    D  a name Brenna hid takes its number with it, and nobody else's.

  FRONT points it at another copy of the front plugin. Read only, apart from its temp folders, which it removes.
*/
const fs = require('fs');
const path = require('path');
const standIn = require('../../tests/stand-in-server.js');
const t = standIn.checks();
const yes = t.yes;

const ROOT = path.join(__dirname, '..', '..');
const front = fs.readFileSync(process.env.FRONT || path.join(ROOT, 'game', 'plugins', 'thornswood-front.js'), 'utf8').replace(/\r/g, '');

const CATALOGUE = standIn.npcCatalogue();
const P = CATALOGUE.population;
const LEDGER = require('../../scripts/ops/New-AlphaMerchantLedger.js')
  .createAlphaMerchantLedger(require('../../game/data/merchant-roster.json'), require('../../game/data/npc-population.json'));
const w = standIn.world({
  name: 'ids-over-everybody',
  settings: { loadOrder: P.plugins, thornswoodServer: 'dev' },
  loadOrder: P.plugins,
  files: { 'private/merchant-ledger.json': LEDGER, 'private/merchant-ledger.initialized': '1' }
});
w.cast(CATALOGUE, { imperial: '13744:Skyrim.esm', breton: '13741:Skyrim.esm', woodelf: '13749:Skyrim.esm', nord: '13746:Skyrim.esm' });

const MARKET = '1a26f:Skyrim.esm';   // Whiterun's market
const NUMBER = { brenna: 1234500001, corvin: 1234500002, dagny: 987600003 };
const BRENNA = w.person(0xff000c00, { profileId: NUMBER.brenna, name: 'Brenna', cell: MARKET, pos: [-800, 400, -1200] });
const CORVIN = w.person(0xff000c01, { profileId: NUMBER.corvin, name: 'Corvin', cell: MARKET, pos: [-700, 400, -1200] });
const DAGNY = w.person(0xff000c02, { profileId: NUMBER.dagny, name: 'Dagny', cell: MARKET, pos: [-600, 400, -1200] });
const ALL = [BRENNA, CORVIN, DAGNY];

yes('P0 the whole gamemode loads over the stand-in', w.boot());
if (!w.loaded()) { t.done(w); }
ALL.forEach(w.arrive);
w.run(10000);
const hex = (a) => a.toString(16);
function say(a, text) { w.say(a, text); w.run(300); const h = w.heard(a); return h[h.length - 1] || ''; }
say(BRENNA, '/friend ' + hex(CORVIN));
say(CORVIN, '/yes');
w.run(3000);

// ---------------------------------------------------------- one person's game --
/*
  What Brenna's game does with it: the client runs the property's script over
  the value it was sent (gamemodeUpdateService.ts), keeps the text of each
  name it draws in storage.idTextNickname by the server's form id
  (sweetTaffyNicknamesService.ts), and the front draws under each.
*/
function gameOf(viewer) {
  const texts = new Map();
  const g = {};
  const handlers = [];
  let nextText = 1;
  const sp = {
    storage: { idTextNickname: {} },
    on: (ev, fn) => { if (ev === 'update') { handlers.push(fn); } },
    createText: (x, y, text, color) => { texts.set(nextText, { x, y, text, color, size: 1 }); return nextText++; },
    destroyText: (id) => { texts.delete(id); },
    getTextPos: (id) => [texts.get(id).x, texts.get(id).y],
    getTextSize: (id) => texts.get(id).size,
    setTextPos: (id, x, y) => { Object.assign(texts.get(id), { x, y }); },
    setTextSize: (id, size) => { texts.get(id).size = size; },
    setTextColor: (id, color) => { texts.get(id).color = color; }
  };
  const part = (from, to) => {
    const a = front.indexOf(from), b = front.indexOf(to, a);
    if (a < 0 || b < 0) { throw new Error('not in the front: ' + from); }
    return front.slice(a, b);
  };
  const line = (name) => (new RegExp('  const ' + name + ' = \\[.*\\];').exec(front) || [''])[0] + '\n';
  const T = new Function('sp', 'globalThis', 'guard', 'say', 'PROFILE',
    line('PARTY_COLOUR') + line('PLAIN_COLOUR') + line('HIDDEN_COLOUR') +
    part('  function nearList() {', '  /** Draw or clear the little panel') +
    part('  const tagWrote = {};', '  function markerFor(hex, name) {') +
    '\nreturn { tagWants: tagWants };')(sp, g, (n, f) => f, () => { }, w.prop(viewer, 'profileId'));
  const state = {};
  const script = new Function('ctx', 'globalThis', w.propertyDefinition('thornswoodNear').updateOwner);
  return {
    // A name over each of these people, as the client writes it.
    names(people) {
      people.forEach((who, i) => {
        const id = sp.createText(300 * (i + 1), 200, who.name, [1, 1, 1, 0.8]);
        sp.setTextSize(id, 0.5);
        sp.storage.idTextNickname[who.id] = id;
      });
    },
    frame() {
      script({ value: w.prop(viewer, 'thornswoodNear'), state, getFormIdInServerFormat: (id) => id, getFormIdInClientFormat: (id) => id }, g);
      T.tagWants({});
      handlers.forEach((fn) => fn());
    },
    // The text drawn under this person's name, or '' for none.
    under(who) {
      const name = texts.get(sp.storage.idTextNickname[who]);
      const row = [...texts.values()].find((x) => x !== name && x.x === name.x && x.y > name.y);
      return row && row.color[3] > 0.5 && row.size > 0 ? row.text : '';
    }
  };
}
const nameFor = (viewer, who) => ((w.prop(viewer, 'thornswoodNear') || {}).w || {})[hex(who)];
function look() {
  const game = gameOf(BRENNA);
  game.names([CORVIN, DAGNY].map((id) => ({ id, name: (nameFor(BRENNA, id) || {}).n })));
  game.frame();
  return { corvin: game.under(CORVIN), dagny: game.under(DAGNY) };
}
const both = (seen) => seen.corvin === '#' + NUMBER.corvin && seen.dagny === '#' + NUMBER.dagny;

// ------------------------------------------------------- A. friend and stranger --
let seen = look();
yes('A1 Corvin is Brenna\'s friend and shows by name; Dagny is not, and shows as Stranger',
  nameFor(BRENNA, CORVIN).n === 'Corvin' && nameFor(BRENNA, DAGNY).n === 'Stranger');
yes('A2 the friend has their number under their name (' + seen.corvin + ')', seen.corvin === '#' + NUMBER.corvin);
yes('A3 the stranger has theirs under "Stranger" (' + seen.dagny + ')', seen.dagny === '#' + NUMBER.dagny);

// ------------------------------------------------------------ B. what changes --
say(BRENNA, '/friend ' + hex(DAGNY));
say(DAGNY, '/yes');
w.run(3000);
seen = look();
yes('B1 Dagny is a friend now, and both numbers are still there (' + JSON.stringify(seen) + ')',
  nameFor(BRENNA, DAGNY).n === 'Dagny' && both(seen));
say(BRENNA, '/friend remove ' + NUMBER.dagny);
ALL.forEach(w.leave);
w.run(3000);
ALL.forEach(w.arrive);
w.run(5000);
seen = look();
yes('B2 and after Dagny is a stranger again and everybody left the world and came back (' + JSON.stringify(seen) + ')',
  nameFor(BRENNA, DAGNY).n === 'Stranger' && both(seen));

// ----------------------------------------------- C. the number in a report --
say(BRENNA, '/report ' + seen.dagny + ' shoved me off the bridge');
const reports = w.logged(/\/report from profile/);
yes('C1 /report with the number under the stranger goes to staff as a report about Dagny (' + (reports[0] || 'no report') + ')',
  reports.length === 1 && reports[0].indexOf('from profile ' + NUMBER.brenna + ' about ' + NUMBER.dagny + ' ') >= 0);

// --------------------------------------------------------- D. a hidden name --
say(BRENNA, '/hidename ' + hex(CORVIN));
w.run(3000);
seen = look();
yes('D1 a name Brenna hid takes its number with it, and the stranger keeps theirs (' + JSON.stringify(seen) + ')',
  seen.corvin === '' && seen.dagny === '#' + NUMBER.dagny);

t.done(w);
