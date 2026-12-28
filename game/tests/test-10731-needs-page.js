'use strict';
/*
  test-10731-needs-page.js

  Staff, Rules, Needs said nowhere that hunger, thirst and rest were paused, and
  a row with no unit read as the one above it ("-20 real days", #10731).

    P  the pause. The page says Paused or Counting and its button sends one
       line; the server keeps it over a restart, writes it in the staff log,
       tells everybody's bar at once, charges nobody for the time it was paused
       and banks what was used before it; Reset to defaults leaves it alone; and
       somebody who may not change the needs rules cannot switch it.
    U  the rows. On every page of numbers a line says what its number counts and
       shows no minus, every number of the Needs page has a place, and what is
       typed as a loss is kept as the server keeps it.

      node game/tests/test-10731-needs-page.js

  Read only.
*/
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const standInEngine = require('../../tests/stand-in-engine');
const makePage = require('../../tests/fixtures/panel-page');
const ROOT = path.join(__dirname, '..', '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8').split('\r').join('');

let pass = 0, fail = 0;
function yes(what, ok, more) {
  if (ok) { pass++; console.log('PASS  ' + what); } else { fail++; console.log('FAIL  ' + what + (more === undefined ? '' : ' | ' + more)); }
}
const gm = read('game/gamemode.js');
function block(name, end) {
  const a = gm.indexOf('// ==== thornswood ' + name + ' ====');
  return gm.slice(a, gm.indexOf('// ==== end thornswood ' + (end || name) + ' ====', a));
}
const BLOCKS = [block('progression'), block('needs: hunger, thirst and exhaustion', 'needs'), block('injury and disease'), block('server menu')];

const STAFF = 2, NOBODY = 3, HOUR = 3600000;
const ACTOR = { 2: 0xff000002, 3: 0xff000003 };
function server(files, name) {
  let now = 1800000000000;
  const props = {}, records = [];
  class Clock extends Date { constructor(...a) { super(...(a.length ? a : [now])); } static now() { return now; } }
  const box = { console: { log() {} }, Math, JSON, Date: Clock };
  box.globalThis = box;
  box.__thornswoodCommandRoles = { admin: () => false, staff: (pid) => pid === STAFF };
  box.__thornswoodToProfile = () => {};
  box.__thornswoodStaff = { record: (...a) => records.push(a) };
  box.__thornswoodSocial = { together: () => false };
  const disk = { readFileSync: (f) => { if (!(f in files)) { throw Object.assign(new Error('no file'), { code: 'ENOENT' }); } return files[f]; }, mkdirSync() {} };
  box.require = (n) => n === 'fs' ? disk : require(n);
  box.mp = standInEngine({
    makeProperty() {},
    getServerSettings: () => ({ privDir: 'private', thornswoodServer: name, port: name === 'dev' ? 7787 : 7777 }),
    get: (id, key) => {
      if (id === 0 && key === 'onlinePlayers') return [ACTOR[2], ACTOR[3]];
      if (key === 'profileId') return Number(Object.keys(ACTOR).find((p) => ACTOR[p] === id)) || 0;
      if (key === 'worldOrCellDesc') return '3c:Skyrim.esm';
      const v = props[id + ':' + key];
      return v === undefined ? undefined : JSON.parse(JSON.stringify(v));
    },
    set: (id, key, v) => { props[id + ':' + key] = JSON.parse(JSON.stringify(v)); },
    writeFileWhole: (f, text) => { files[f] = text; }
  });
  box.setInterval = () => 0; box.clearInterval = () => {};
  box.guard = (n, f) => f; box.notify = () => {}; box.say = () => {}; box.log = () => {};
  box.WORLDSPACES = new Set(['3c:Skyrim.esm']);
  box.table = () => ({});
  vm.createContext(box);
  BLOCKS.forEach((b) => vm.runInContext(b, box));
  const M = box.__thornswoodServerMenu, N = box.__thornswoodNeeds;
  return { M, N, records, files,
    needs: (pid) => props[ACTOR[pid] + ':thornswoodNeeds'],
    seed: (pid, v) => { N.settle(ACTOR[pid]); props[ACTOR[pid] + ':thornswoodNeeds'] = Object.assign(props[ACTOR[pid] + ':thornswoodNeeds'], v, { at: now }); },
    later: (ms) => { now += ms; },
    view: (pid) => M.viewFor(pid),
    said: (pid) => props[ACTOR[pid] + ':thornswoodMenu'],
    run: (pid, line) => M.command(line.split(' ').slice(1), pid, ACTOR[pid], 'Name' + pid) };
}
function menu(view) {
  const p = makePage();
  p.doc.createElementNS = (_, tag) => p.doc.createElement(tag);
  p.run('bridge', read('game/ui/thornswood-bridge.js'));
  p.run('menu', require('../../tests/fixtures/esc-menu').source());
  p.api = p.win.thornswoodMenu;
  p.api.setOffice({ staff: true, door: null });
  p.api.setData(view);
  p.api.open();
  p.doc.querySelectorAll('[data-tab]').find((n) => n.getAttribute('data-tab') === 'exhaustion').click();
  p.pause = () => p.doc.querySelectorAll('[data-pause]')[0];
  p.words = () => p.doc.querySelector('.body').textContent;
  p.line = () => p.sent.filter((l) => /^\/menustaff (save|reset) /.test(l)).pop() || '';
  p.press = (words) => p.doc.querySelectorAll('button').find((b) => b.textContent === words).click();
  return p;
}
const paused = (s) => s.view(STAFF).pages.exhaustion.fields.find((f) => f.key === 'needs.paused').value;

// ------------------------------------------------------------ P: the pause
{
  const dev = server({}, 'dev'), main = server({}, 'main');
  yes('P1 Dev starts paused and Main counting', paused(dev) === 1 && paused(main) === 0);
  const p = menu(dev.view(STAFF)), q = menu(main.view(STAFF));
  yes('P2 the page says which, with the button that changes it',
    /Hunger, thirst and restPausedUnpause/.test(p.words()) && /Hunger, thirst and restCountingPause/.test(q.words()), p.words().slice(0, 80));
  yes('P3 the pause is not one of the numbers too', !p.doc.querySelectorAll('[data-rule]').some((n) => n.getAttribute('data-rule') === 'needs.paused') && !/The rest/.test(p.words()));

  dev.seed(STAFF, { food: 60, drink: 60, rest: 60 }); dev.seed(NOBODY, { food: 60, drink: 60, rest: 60 });
  dev.later(HOUR);
  p.pause().click();
  yes('P4 one press sends one line with only the pause', / needs\.paused=0$/.test(p.line()) && p.line().split(' ').length === 6, p.line());
  dev.run(NOBODY, p.line());
  yes('P5 somebody who may not change the needs rules cannot switch it', dev.N.paused() === true && dev.M.state.revision === 0);
  dev.run(STAFF, p.line());
  yes('P6 the line starts the meters with no restart', dev.N.paused() === false && paused(dev) === 0);
  yes('P7 everybody\'s bar is told at once', dev.needs(STAFF).survivalPaused === false && dev.needs(NOBODY).survivalPaused === false);
  yes('P8 the hour it was paused is not charged', dev.needs(NOBODY).food === 60 && dev.needs(NOBODY).drink === 60);
  yes('P9 the staff log and the page say it in words',
    dev.records.length === 1 && dev.records[0].some((x) => /Hunger, thirst and rest count again/.test(String(x))) && /^Hunger, thirst and rest count again\. It is in the staff log\.$/.test(dev.said(STAFF).said), JSON.stringify(dev.records));
  dev.later(HOUR / 2);
  dev.N.settle(ACTOR[NOBODY], undefined);
  yes('P10 and from then on they count', dev.needs(NOBODY).food < 60 && dev.needs(NOBODY).drink < 60 && dev.needs(NOBODY).rest < 60);

  const again = server(dev.files, 'dev');
  yes('P11 a restart keeps it', again.N.paused() === false && paused(again) === 0 && !again.M.state.error);

  const before = again.M.state.revision;
  again.run(STAFF, '/menustaff save exhaustion ' + again.M.state.session + ' ' + before + ' rest.drain=20');
  again.run(STAFF, '/menustaff reset exhaustion ' + again.M.state.session + ' ' + (before + 1));
  yes('P12 Reset to defaults puts the numbers back and leaves the pause alone', again.N.NEEDS.drain.rest === 12.5 && again.N.paused() === false);

  main.seed(NOBODY, { food: 60, drink: 60, rest: 60 });
  main.later(HOUR / 2);
  q.pause().click();
  main.run(STAFF, q.line());
  const held = main.needs(NOBODY);
  yes('P13 pausing banks what was used up to then and tells the bar', main.N.paused() === true && held.survivalPaused === true && held.food < 60 && held.food > 40);
  main.later(HOUR);
  main.N.settle(ACTOR[NOBODY]);
  yes('P14 and nothing moves after it', main.needs(NOBODY).food === held.food && main.needs(NOBODY).rest === held.rest);
}

// ------------------------------------------------------------ U: the rows
{
  const s = server({}, 'main'), view = s.view(STAFF), p = menu(view);
  const bare = [], minus = [], lines = (b) => !b.heads;
  const at = {};
  view.pages.exhaustion.fields.forEach((f) => { at[f.key] = f; });
  ['exhaustion', 'craftwork', 'fishing', 'gameplay', 'treeRules'].forEach((page) => {
    p.win.thornswoodMenuKit.ruleTables(page).forEach((part) => (part.left || []).concat(part.right || []).filter(lines).forEach((b) => b.rows.forEach((r) => {
      const cell = Array.isArray(r[1]) ? r[1] : [r[1]], f = at[cell[0]];
      if (!r[2]) bare.push(r[0]);
      if (f && f.def * (cell[1] || 1) < 0) minus.push(r[0]);
    })));
  });
  yes('U1 every line says what its number counts', !bare.length, bare.join('; '));
  yes('U2 and none shows a minus', !minus.length, minus.join('; '));

  const parts = p.doc.querySelectorAll('[data-chip]').map((n) => n.getAttribute('data-chip'));
  yes('U3 every number of the Needs page has a place, with nothing left under The rest', parts.length === 8 && parts.indexOf('The rest') < 0, parts.join(', '));
  p.doc.querySelectorAll('[data-chip]').find((n) => n.getAttribute('data-chip') === 'Injury and disease').click();
  const eye = () => p.doc.querySelectorAll('[data-rule]').find((n) => n.getAttribute('data-rule') === 'needs.injury.eye.MarksmanPowerMod');
  yes('U4 a lost eye reads as 20 % off, from 0 to 100', eye().value === '20' && String(eye().min) === '0' && String(eye().max) === '100' && Number(eye().step) > 0, [eye().value, eye().min, eye().max, eye().step].join(' '));
  eye().value = '-5'; eye().oninput(); p.press('Save');
  yes('U5 a minus typed there is said and not sent', !p.line());
  eye().value = '30'; eye().oninput(); p.press('Save');
  yes('U6 and 30 is kept as the server keeps it, -30', / needs\.injury\.eye\.MarksmanPowerMod=-30$/.test(p.line()), p.line());
  s.run(STAFF, p.line());
  yes('U7 which the server takes', s.said(STAFF).pages.exhaustion.fields.find((f) => f.key === 'needs.injury.eye.MarksmanPowerMod').value === -30, s.said(STAFF).said);
}

console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
