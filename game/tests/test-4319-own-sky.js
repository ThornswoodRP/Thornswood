'use strict';
/*
  test-4319-own-sky.js

      node game\tests\test-4319-own-sky.js

  Thornswood #4319. The season block picked a sky for anybody out of doors
  by the hold capital nearest their position, and knew only Solstheim as a
  worldspace with coordinates of its own. So Blackreach, the Soul Cairn,
  Sovngarde, Apocrypha, the Forgotten Vale and the arena's floors got the
  Cathedral Weathers roll of whichever mainland hold their own numbers fell
  nearest, forced on the person's game, and the needs block put the
  season's outdoor shift and winter's faster cooling on them too.

  Decided now (docs/systems/temperature.md, "The season and the sky"): the
  season and the roll are the province's, Tamriel's map and Solstheim. In a
  worldspace the wake code knows has coordinates of its own (ownWorldOf,
  DATA.ownWorlds, #1909) the server forces no sky, so the game's own weather
  there stays; the season does not shift the outdoor target; winter does not
  cool faster; and a chest there is not cold storage.

  The WHOLE of game/gamemode.js over the stand-in server
  (tests/stand-in-server.js), in winter. Brenna stands in Tamriel, Corvin in
  the Soul Cairn, Aldis in Blackreach and Dara on Solstheim, each reporting
  out of doors with the needs block's own /place line.

    K  The table: the Soul Cairn and Blackreach are worldspaces with
       coordinates of their own, Solstheim is too, and Tamriel is not.
    S  The sky: Tamriel and Solstheim get the shared roll, forced; the Soul
       Cairn and Blackreach get no forced sky, and keep the sky their game
       reports, and none of them is a hold's climate.
    T  The target: winter makes Tamriel 6 colder than spring; in the Soul
       Cairn and Blackreach the target is the same in both seasons.
    C  The cooling: over the same minutes from the same reading, the Soul
       Cairn cools the same in winter as in spring; Tamriel cools faster in
       winter.
    F  Cold storage: a chest out of doors in Blackreach above the mainland's
       high mountain height is not cold storage; the same chest in Tamriel
       is. Winter's every chest anywhere (Patrick, 26 Oct) is not changed.
    Z  No handler threw.

  Read only, apart from the stand-in's temp folders, which it removes.
*/
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const standIn = require('../../tests/stand-in-server');
const t = standIn.checks(), yes = t.yes;

const TAMRIEL = '3c:Skyrim.esm';
const SOUL_CAIRN = '1408:Dawnguard.esm';
const BLACKREACH = '1ee62:Skyrim.esm';
const SOLSTHEIM = '800:Dragonborn.esm';
const SOUL_CAIRN_SKY = '1407:Dawnguard.esm';   // SoulCairnAmb01, the game's own

// The stand-in reads gamemode-tables beside the file, as the server does.
const gm = path.join(__dirname, '../.test-4319-' + crypto.randomBytes(8).toString('hex') + '.js');
fs.writeFileSync(gm, fs.readFileSync(process.env.GM || path.join(__dirname, '../gamemode.js'), 'utf8'));
let w;
try {
  w = standIn.world({ name: '4319-own-sky', gm, settings: { thornswoodServer: 'main' } });
  const BRENNA = 0xff004319, CORVIN = 0xff00431a, ALDIS = 0xff00431b, DARA = 0xff00431c;
  w.person(BRENNA, { profileId: 1000, name: 'Brenna', cell: TAMRIEL, pos: [0, 0, 0] });
  w.person(CORVIN, { profileId: 1001, name: 'Corvin', cell: SOUL_CAIRN, pos: [0, 0, 0] });
  w.person(ALDIS, { profileId: 1002, name: 'Aldis', cell: BLACKREACH, pos: [0, 0, 0] });
  w.person(DARA, { profileId: 1003, name: 'Dara', cell: SOLSTHEIM, pos: [30000, 37000, 0] });
  yes('the whole gamemode loads', w.boot());
  if (!w.loaded()) { console.log(w.loadError()); }
  else {
    [BRENNA, CORVIN, ALDIS, DARA].forEach(a => w.arrive(a));
    w.run(30000);
    const box = w.box(), S = box.__thornswoodSeason, N = box.__thornswoodNeeds;
    const WEEK = S.WEEK;
    box.__thornswoodSeasonUnit = () => 0;
    S.resetRolls();
    const winter = () => S.setEpoch(w.now() - 3 * WEEK - 1000);
    const spring = () => S.setEpoch(w.now() - 1000);
    const hex = desc => (w.idOf(desc) >>> 0).toString(16);
    function report(actor, sky) { w.say(actor, '/place outdoors ' + (sky || '-') + ' 0 0 0 -'); w.run(2100); }
    const sky = actor => (w.prop(actor, 'thornswoodSky') || {}).desc;

    // ---- K: the table -------------------------------------------------------
    const ownWorlds = (require('../../tests/gamemode-tables.js').table('DATA') || {}).ownWorlds || {};
    const own = d => Object.prototype.hasOwnProperty.call(ownWorlds, d);
    yes('K1 the wake table has the Soul Cairn and Blackreach as worldspaces with coordinates of their own',
      own(SOUL_CAIRN) && own(BLACKREACH));
    yes('K2 it has Solstheim too, and not Tamriel', own(SOLSTHEIM) && !own(TAMRIEL));

    // ---- S: the sky ---------------------------------------------------------
    winter();
    report(BRENNA); report(DARA);
    report(CORVIN, hex(SOUL_CAIRN_SKY)); report(ALDIS);
    yes('S1 Tamriel gets a forced Cathedral Weathers sky (' + sky(BRENNA) + ')',
      /Cathedral Weathers\.esp$/.test(String(sky(BRENNA))));
    yes('S2 Solstheim keeps its own roll, forced as before (' + sky(DARA) + ')',
      /Cathedral Weathers\.esp$/.test(String(sky(DARA))) &&
      S.climateOf(DARA, { place: 'outdoors', high: 0 }) === 'DLC2SolstheimLocation');
    yes('S3 the Soul Cairn and Blackreach get no forced sky, so the game\'s own weather stays (' +
        JSON.stringify(sky(CORVIN)) + ', ' + JSON.stringify(sky(ALDIS)) + ')',
      sky(CORVIN) === '' && sky(ALDIS) === '');
    const cc = S.climateOf(CORVIN, { place: 'outdoors', high: 0 });
    const ac = S.climateOf(ALDIS, { place: 'outdoors', high: 9000 });
    yes('S4 neither is a mainland hold\'s climate, nor the high mountains (' + cc + ', ' + ac + ')',
      cc === ac && !/HoldLocation$/.test(cc) && ac !== 'mountains' && !S.snowy(ac));
    const adj = S.skyAdjust(CORVIN, { place: 'outdoors', sky: hex(SOUL_CAIRN_SKY), high: 0 });
    yes('S5 the Soul Cairn keeps the sky its game reports, with no roll (' + JSON.stringify(adj) + ')',
      adj.sky === hex(SOUL_CAIRN_SKY) && adj.id === 0 && adj.kind === '' && adj.place === 'outdoors');
    yes('S6 the season reaches Tamriel and Solstheim and not the Soul Cairn or Blackreach',
      typeof S.seasonHere === 'function' && S.seasonHere(BRENNA) && S.seasonHere(DARA) && !S.seasonHere(CORVIN) && !S.seasonHere(ALDIS));

    // ---- T: the target ------------------------------------------------------
    const target = actor => N.view(actor).tempTarget;
    winter();
    const bw = target(BRENNA), cw = target(CORVIN), aw = target(ALDIS);
    spring();
    const bs = target(BRENNA), cs = target(CORVIN), as = target(ALDIS);
    yes('T1 winter puts Tamriel\'s target below spring\'s (' + bw + ' against ' + bs + ')', bw < bs);
    yes('T2 the Soul Cairn\'s target is the same in winter and spring (' + cw + ', ' + cs + ')', cw === cs);
    yes('T3 and Blackreach\'s (' + aw + ', ' + as + ')', aw === as);

    // ---- C: the cooling -----------------------------------------------------
    function cooled(actor, season) {
      season();
      N.setForTesting(actor, 'temp', 95);
      w.run(90000);
      return N.view(actor).temp;
    }
    const cwin = cooled(CORVIN, winter), cspr = cooled(CORVIN, spring);
    const bwin = cooled(BRENNA, winter), bspr = cooled(BRENNA, spring);
    yes('C1 the Soul Cairn cools the same in winter as in spring (' + cwin + ', ' + cspr + ')', cwin === cspr);
    yes('C2 while Tamriel cools further in winter (' + bwin + ' against ' + bspr + ')', bwin < bspr);

    // ---- F: cold storage ----------------------------------------------------
    const spoil = box.__thornswoodSpoilage;
    const CHEST = 0xff00431d;
    w.ref(CHEST, { cell: BLACKREACH, pos: [0, 0, S.high + 500] });
    const coldOf = id => (spoil && spoil.storageTime) ? spoil.storageTime(id, w.now(), 0, w.now()).cold : null;
    const coldThere = coldOf(CHEST);
    w.moveTo(CHEST, TAMRIEL, [0, 0, S.high + 500]);
    const coldHome = coldOf(CHEST);
    yes('F1 a chest high in Blackreach is not cold storage, and the same chest as high in Tamriel is (' +
        coldThere + ', ' + coldHome + ')', coldThere === false && coldHome === true);
  }
} finally {
  try { fs.unlinkSync(gm); } catch (e) { }
  if (w) { t.done(w); }
}
