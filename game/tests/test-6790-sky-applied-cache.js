'use strict';
// Queued place reports -> the whole gamemode's actual registered owner script.
// The registration recorder observes makeProperty without replacing its behavior.
const standIn = require('../../tests/stand-in-server');
const t = standIn.checks(), yes = t.yes;
const before = "'use strict';\n" + 'globalThis.__test6790Properties = {};\n' +
  'var __test6790MakeProperty = mp.makeProperty;\n' +
  'mp.makeProperty = function(name, options) {\n' +
  '  globalThis.__test6790Properties[name] = options;\n' +
  '  return __test6790MakeProperty.apply(this, arguments);\n' +
  '};\n' +
  'var __test6790Set = mp.set;\n' +
  'mp.set = function(actor, name, value) {\n' +
  '  if (name === "thornswoodSky" && globalThis.__testSkyWrite) { globalThis.__testSkyWrite(actor, value); }\n' +
  '  return __test6790Set.apply(this, arguments);\n' +
  '};\n';
let w, finished = false;
try {
  w = standIn.world({ name: '6790-sky-applied', before, settings: { thornswoodServer: 'main' } });
  const a = w.person(0xff006790, { profileId: 1000, name: 'Brenna', cell: '3c:Skyrim.esm', pos: [0, 0, 0] });
  const b = w.person(0xff006791, { profileId: 1001, name: 'Corvin', cell: '3c:Skyrim.esm', pos: [20, 0, 0] });
  yes('the whole gamemode loads', w.boot());
  if (w.loaded()) {
    w.arrive(a); w.arrive(b); w.run(30000);
    const box = w.box(), S = box.__thornswoodSeason;
    box.__thornswoodSeasonUnit = () => 0;
    S.resetRolls();
    // A client says indoors only in a room, and the server takes the room
    // from the cell it has them in (#7805), so the report walks them there
    // (the Bannered Mare) and back out to Tamriel.
    const spot = new Map([[a, [0, 0, 0]], [b, [20, 0, 0]]]);
    function report(actor, kind = 'outdoors') {
      w.moveTo(actor, kind === 'indoors' ? '1605e:Skyrim.esm' : '3c:Skyrim.esm', spot.get(actor));
      w.say(actor, '/place ' + kind + ' - 0 ' + (kind === 'indoors' ? 1 : 0) + ' 0 -'); w.run(2100);
    }
    report(a); report(b);
    const def = box.__test6790Properties.thornswoodSky;
    const value = actor => w.prop(actor, 'thornswoodSky');
    yes('the actual registration is owner-only and contains its client script', !!def && def.isVisibleByOwner && !def.isVisibleByNeighbors && !!def.updateOwner);
    yes('actual queued reports publish the same nonzero shared sky to both people', !!value(a).desc && value(a).desc === value(b).desc);
    const sky = value(a).desc, run = new Function('ctx', def.updateOwner);
    // The stand-in sends a JSON copy on each read. The real client's owner
    // model retains the decoded property until a new network value arrives.
    const deliveries = new Map();
    function ownerPayload(actor) {
      const read = value(actor);
      const current = deliveries.get(actor);
      if (current && current.desc === read.desc && current.at === read.at) { return current; }
      deliveries.set(actor, read);
      return read;
    }
    function owner(actor = a) {
      const o = { form: true, weather: true, forceThrows: false, releaseThrows: false, calls: [], state: {} };
      const weather = { forceActive(override) { o.calls.push(['force', override]); if (o.forceThrows) throw Error('native force refused'); } };
      o.ctx = { value: ownerPayload(actor), state: o.state, sp: {
        // The sky comes by plugin (#6245); this game's load order is the stand-in's.
        Game: { getFormEx(id) { o.calls.push(['form', id]); return o.form ? { id } : null; },
                getModByName(f) { const id = w.idOf('1:' + f); return id ? id >>> 24 : 255; }, getLightModByName() { return 0xffff; } },
        Weather: { from() { return o.weather ? weather : null; }, releaseOverride() {
          o.calls.push(['release']); if (o.releaseThrows) throw Error('native release refused');
        } }
      } };
      o.run = (v = ownerPayload(actor)) => { o.ctx.value = v; run(o.ctx); };
      o.forces = () => o.calls.filter(c => c[0] === 'force').length;
      o.releases = () => o.calls.filter(c => c[0] === 'release').length;
      return o;
    }
    const missing = owner(); missing.form = false; missing.run();
    yes('an unavailable native form is not marked applied', missing.state.thornswoodSkyId !== sky && missing.forces() === 0);
    missing.form = true; missing.run();
    yes('the unchanged shared value applies once its native form exists', missing.forces() === 1 && missing.state.thornswoodSkyId === sky);
    const afterApply = missing.calls.length; missing.run(); missing.run();
    yes('successfully applied unchanged frames make no extra native calls', missing.calls.length === afterApply);

    const unresolved = owner(); unresolved.weather = false; unresolved.run();
    yes('a form that does not resolve to Weather is not marked applied', unresolved.state.thornswoodSkyId !== sky && unresolved.forces() === 0);
    unresolved.weather = true; unresolved.run();
    yes('the same shared value applies after Weather resolution becomes available', unresolved.forces() === 1 && unresolved.state.thornswoodSkyId === sky);

    const refused = owner(); refused.forceThrows = true; refused.run();
    yes('a throwing native force does not publish a successful cache entry', refused.state.thornswoodSkyId !== sky);
    refused.forceThrows = false; refused.run();
    yes('a later normal owner update can apply the still-requested sky', refused.forces() === 2 && refused.state.thornswoodSkyId === sky && refused.calls.every(c => c[0] !== 'force' || c[1] === true));

    const releasedSky = { desc: '' };
    const release = owner(); release.run(); release.releaseThrows = true; release.run(releasedSky);
    yes('a refused native release keeps the previously applied cache entry', release.state.thornswoodSkyId === sky);
    release.releaseThrows = false; release.run(releasedSky);
    yes('the still-requested release commits its cache only after native success', release.releases() === 2 && release.state.thornswoodSkyId === '');
    const releasedCalls = release.calls.length; release.run(releasedSky);
    yes('an unchanged successful release makes no further native calls', release.calls.length === releasedCalls);
    const unavailableRelease = owner(); unavailableRelease.run();
    const releaseNative = unavailableRelease.ctx.sp.Weather.releaseOverride;
    delete unavailableRelease.ctx.sp.Weather.releaseOverride; unavailableRelease.run({ desc: '' });
    yes('an unavailable release method is not cached as a completed release', unavailableRelease.state.thornswoodSkyId === sky);
    unavailableRelease.ctx.sp.Weather.releaseOverride = releaseNative; unavailableRelease.run({ desc: '' });
    yes('an available release method completes the unchanged indoor request', unavailableRelease.releases() === 1 && unavailableRelease.state.thornswoodSkyId === '');

    const first = owner(), second = owner(b); first.run(); second.run();
    yes('independent arrival contexts each apply the shared roll once', first.forces() === 1 && second.forces() === 1);
    const indoor = { place: 'indoors' }, outdoor = { place: 'outdoors', high: 0 };
    const climate = S.climateOf(a, outdoor);
    const shared = S.ensureRoll(climate, w.now());
    const deadline = shared.until, originalSky = shared.desc;
    yes('the published sky names the climate whose roll it is', value(a).climate === climate && value(b).climate === climate);

    // #6487: through a door and back, the sky stays the shared one.
    report(a, 'indoors'); first.run();
    yes('an indoor report keeps the outdoor sky forced, with no release (#6487)',
      value(a).desc === originalSky && value(a).climate === climate &&
      first.releases() === 0 && first.forces() === 1 && first.state.thornswoodSkyId === originalSky);
    report(a); first.run();
    yes('the door back out is the same sky, with no native call at all',
      value(a).desc === originalSky && first.forces() === 1 && first.releases() === 0 &&
      S.ensureRoll(climate, w.now()).until === deadline);
    report(b); second.run();
    yes('another person in that climate keeps the same roll without a new force', value(b).desc === originalSky && second.forces() === 1);

    // The climate rolls again while somebody is inside: the room follows it.
    report(a, 'indoors'); first.run();
    box.__thornswoodSeasonUnit = () => 0.99; S.resetRolls();
    const insideRoll = S.ensureRoll(climate, w.now()).desc;
    report(a, 'indoors'); first.run();
    yes('indoors follows the new roll of the climate walked in from',
      insideRoll !== originalSky && value(a).desc === insideRoll && value(a).climate === climate &&
      first.forces() === 2 && first.releases() === 0);
    report(a); first.run();
    yes('stepping out under that roll makes no further native call', value(a).desc === insideRoll && first.forces() === 2);

    // #6487: away while the roll changes. The engine's spawn (spawn.ts in
    // the fork, #1651) asks the gamemode's loading hook before it hands the
    // character over, so the owner's game loads with today's sky.
    function away(actor, unitValue) {
      w.leave(actor);
      box.__thornswoodSeasonUnit = () => unitValue; S.resetRolls();
      const todays = S.ensureRoll(climate, w.now()).desc;
      const stored = value(actor).desc;
      box.__thornswoodSpawn.loading(actor);
      const loaded = value(actor).desc;
      w.arrive(actor);
      return { todays, stored, loaded };
    }
    const outLogin = away(a, 0.5);
    yes('a login outdoors writes the roll of today before the character is handed over',
      outLogin.stored !== outLogin.todays && outLogin.loaded === outLogin.todays && value(a).climate === climate);
    report(a, 'indoors');
    const inLogin = away(a, 0);
    yes('a login indoors writes today\'s roll of the climate walked in from',
      inLogin.stored !== inLogin.todays && inLogin.loaded === inLogin.todays && value(a).climate === climate);
    report(a);
    const arrival = owner(); arrival.run();
    yes('a fresh arrival context applies the stored sky once', value(a).desc === inLogin.todays && arrival.forces() === 1);

    // Native owner state survives another createActor in the same client.
    // Each received custom property is decoded into a new object.
    const reconnect = owner();
    const firstPayload = JSON.parse(JSON.stringify(value(a)));
    reconnect.run(firstPayload);
    const nextPayload = JSON.parse(JSON.stringify(firstPayload));
    reconnect.run(nextPayload);
    const afterReconnect = reconnect.calls.length;
    reconnect.run(nextPayload);
    yes('a fresh owner payload for the same sky is applied and then cached for its own frames',
      reconnect.forces() === 2 && reconnect.calls.length === afterReconnect);

    // #8984: walking into a square of another climate whose roll is the
    // same sky is a new value with the sky already on screen.
    const otherClimate = Object.assign({}, nextPayload, { climate: nextPayload.climate + ' next door', at: nextPayload.at + 1 });
    const beforeOther = reconnect.calls.length;
    reconnect.run(otherClimate);
    yes('a new climate under the sky already applied forces nothing (#8984)',
      reconnect.forces() === 2 && reconnect.calls.length === beforeOther && reconnect.state.thornswoodSkyPayload === otherClimate);
    reconnect.run(JSON.parse(JSON.stringify(otherClimate)));
    yes('that value decoded afresh, as a native load does, forces it again', reconnect.forces() === 3);

    // A worldspace with its own sky (#4319) is the one empty sky.
    reconnect.run({ desc: '', at: 10 });
    const ownSkyPayload = { desc: '', at: 10 };
    reconnect.run(ownSkyPayload);
    const afterTheRelease = reconnect.calls.length;
    reconnect.run(ownSkyPayload);
    yes('a new empty-sky owner payload releases again without repeating the release on every frame',
      reconnect.releases() === 2 && reconnect.calls.length === afterTheRelease);

    // The real map listeners and the real weather owner share a client global.
    // Use the reported plugin index here, independently of the server order.
    const front = require('fs').readFileSync(require('path').join(__dirname, '../plugins/thornswood-front.js'), 'utf8');
    const from = front.indexOf("  // ------------------------------------------------- the map's calendar --");
    const to = front.indexOf("  // ------------------------------------------------ end the map's calendar --", from);
    const client = {}, events = {}, applied = [], names = [];
    let mapForm = null, refuseForce = false;
    const sp = {
      on(ev, f) { (events[ev] ||= []).push(f); },
      Game: {
        getModByName(file) { return file === 'Cathedral Weathers.esp' ? 0x1e : 255; },
        getLightModByName() { return 0xffff; },
        getFormEx(id) { return { id }; }
      },
      DefaultObjectManager: { from(f) { return f.id === 0x31 ? {
        getForm(key) { names.push(key); return key === 'WMWE' ? mapForm : null; }
      } : null; } },
      Weather: {
        from(f) { return f && { forceActive(override) {
          if (refuseForce || !override) throw Error('force failed');
          applied.push(f.id);
        } }; },
        releaseOverride() { applied.push('release'); }
      }
    };
    const ctx = { sp, state: {} };
    const update = new Function('ctx', 'globalThis', def.updateOwner);
    new Function('globalThis', 'sp', 'guard', 'T', front.slice(from, to))(client, sp, (_, f) => f, { js() {} });
    const menu = (ev, name = 'MapMenu') => (events[ev] || []).forEach(f => f({ name }));
    const show = v => { ctx.value = v; update(ctx, client); };
    const rainy = { desc: '88a:Cathedral Weathers.esp', at: 1 };
    const foggy = { desc: '817:Cathedral Weathers.esp', at: 2 };
    const own = { desc: '', at: 3 };
    const rain = 0x1e00088a, fog = 0x1e000817, atlas = 0xa6858;
    show(rainy);
    menu('menuOpen', 'InventoryMenu'); show(rainy);
    yes('a different menu leaves the shared weather alone', applied.length === 1 && applied[0] === rain);
    menu('menuOpen'); show(foggy);
    yes('no regional force on the map while its default object is unavailable', applied.length === 1 && names[0] === 'WMWE');
    mapForm = { id: atlas }; refuseForce = true; show(foggy);
    refuseForce = false; show(foggy);
    for (let i = 0; i < 100; ++i) show(foggy);
    yes('the map gets its own weather once after a failed force', applied.length === 2 && applied[1] === atlas && names.length === 3);
    yes('the place reporter still has the fog over the character', client.thornswoodOpenMap?.skyId === fog);
    menu('menuClose', 'InventoryMenu'); show(rainy);
    yes('a new regional sky changes exposure without covering the map', client.thornswoodOpenMap?.skyId === rain && applied.length === 2);
    menu('menuClose'); refuseForce = true; show(rainy);
    refuseForce = false; show(rainy); show(rainy);
    yes('even the original sky is applied once after closing and a refused restore', !client.thornswoodOpenMap && applied.length === 3 && applied[2] === rain);
    menu('menuOpen'); show(rainy); show(foggy); menu('menuClose'); show(foggy);
    yes('a second visit restores the newest sky, not the sky at entry', applied.slice(3).join() === [atlas, fog].join());
    menu('menuOpen'); show(foggy); menu('menuClose'); show(own); show(own);
    yes('leaving for a world with its own sky releases the override exactly once', applied.slice(5).join() === [atlas, 'release'].join());
    menu('menuOpen'); show(own); menu('menuClose'); show(own);
    yes('a world with no shared sky keeps its native map and weather', applied.length === 7);
    menu('menuOpen'); show(foggy); menu('preLoadGame'); show(rainy);
    yes('a native load clears a map even when the old menu sends no close', !client.thornswoodOpenMap && applied.slice(7).join() === [atlas, rain].join());

    // A native publication can also fail before the owner sees the value.
    const logStart = w.log.length;
    let rejectActor = a, refuse = true, writes = 0;
    box.__testSkyWrite = (actor, desired) => {
      if (actor !== rejectActor) { return; }
      writes++;
      if (refuse) { throw Error('native sky publication refused ' + desired.desc); }
    };
    const beforeA = value(a).desc;
    box.__thornswoodSeasonUnit = () => 0.99; S.resetRolls();
    const wantedA = S.ensureRoll(climate, w.now());
    S.skyAdjust(a, outdoor);
    yes('a refused outdoor publication leaves the previously published sky',
      wantedA.desc !== beforeA && writes === 1 && value(a).desc === beforeA);
    refuse = false;
    S.skyAdjust(a, outdoor);
    S.skyAdjust(a, outdoor);
    yes('the next ordinary outdoor update publishes the same roll once', writes === 2 && value(a).desc === wantedA.desc);
    yes('a refused publication does not reroll or replace the shared sky',
      S.ensureRoll(climate, w.now()).desc === wantedA.desc && S.ensureRoll(climate, w.now()).until === wantedA.until);

    S.skyAdjust(b, indoor);
    const beforeB = value(b).desc;
    box.__thornswoodSeasonUnit = () => 0; S.resetRolls();
    const wantedB = S.ensureRoll(climate, w.now()).desc;
    rejectActor = b;
    writes = 0;
    refuse = true;
    S.skyAdjust(b, indoor);
    yes('a refused indoor publication leaves the previously published sky', wantedB !== beforeB && writes === 1 && value(b).desc === beforeB);
    refuse = false;
    S.skyAdjust(b, indoor);
    S.skyAdjust(b, indoor);
    yes('the next ordinary indoor update publishes the climate\'s roll once', writes === 2 && value(b).desc === wantedB);
    const refusedWrites = w.log.slice(logStart).filter(line => line.includes('could not publish shared sky'));
    yes('both refused writes log the actor, sky and engine error, with no extra lines on success',
      refusedWrites.length === 2 &&
      refusedWrites[0].includes('0x' + a.toString(16) + ' for sky ' + wantedA.desc + ': native sky publication refused ' + wantedA.desc) &&
      refusedWrites[1].includes('0x' + b.toString(16) + ' for sky ' + wantedB + ': native sky publication refused ' + wantedB));
  }
  t.done(w);
  finished = true;
} finally {
  if (w && !finished) w.done();
}
