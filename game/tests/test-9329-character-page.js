'use strict';
/*
  test-9329-character-page.js

  The Character page of the Esc menu (game/ui/thornswood-menu-character.js) in
  a real browser, over a world of one bright colour, read off a screenshot.

    H  the hole: while the game shows the character, the picture's place shows
       the world and nothing the menu paints. On 23 Dec 2026 the window and the
       veil behind it were still drawn over it, so the page said the character
       was live and the box was empty.
    O  the rest of the page looks the same with the hole as without it.
    L  a list or a question that opens over the picture has no hole in it.
    S  a small window whose page scrolls: the hole goes with the picture, stops
       at the edge of the page, and the front plugin is told where it is.
    G  the game's own page (skymp5-front) clears every element's background
       with its * rule, and the menu still paints its window.
    R  the race in the line under the name is the race menu's name for it, not
       the plugin's own word for the record.

      node game\tests\test-9329-character-page.js

  CHROME names a browser; without one H to G print SKIP. Read only.
*/
const fs = require('fs');
const path = require('path');
const C = require('../../tests/chrome-audio');
let passed = 0, failed = 0;
function say(ok, what) { console.log((ok ? 'PASS  ' : 'FAIL  ') + what); if (ok) { passed++; } else { failed++; process.exitCode = 1; } }

// ------------------------------------------------------------- R: the race
{
  const roster = fs.readFileSync(path.join(__dirname, '../gamemode/character-roster.ts'), 'utf8').split('\r').join('');
  const from = roster.indexOf('  var RACES = {'), to = roster.indexOf('\n  }\n', roster.indexOf('  function raceName(id) {')) + 5;
  const bytes = (s) => Array.from(Buffer.from(s + '\0'));
  const records = {
    0x1b019f47: { isLocalized: false, record: { fields: [{ type: 'EDID', data: bytes('1RieklingPurpleRace') }, { type: 'FULL', data: bytes('Riekling Purple') }] } },
    0x00088794: { isLocalized: true, record: { fields: [{ type: 'EDID', data: bytes('NordRaceVampire') }, { type: 'FULL', data: [0x41, 0x42, 0, 0] }] } },
    0x1c000801: { isLocalized: false, record: { fields: [{ type: 'EDID', data: bytes('SnowElfRace') }] } }
  };
  const raceName = new Function('mp', roster.slice(from, to) + '\nreturn raceName;')({ lookupEspmRecordById: (id) => records[id] || {} });
  say(raceName(0x1b019f47) === 'Riekling Purple', 'R1 a riekling reads Riekling Purple, not 1 Riekling Purple (' + raceName(0x1b019f47) + ')');
  say(raceName(0x00088794) === 'Nord Race Vampire', 'R2 a localized plugin, which holds a number for a name, is read by its editor id (' + raceName(0x00088794) + ')');
  say(raceName(0x1c000801) === 'Snow Elf', 'R3 a race with no name of its own is read by its editor id');
  say(raceName(0x13746) === 'Nord', 'R4 the ten races of the game keep their names');
}

// ------------------------------------------------------- H to G: the page
const browser = C.find();
if (!browser) { console.log('SKIP  no Chrome, so the page was not drawn'); console.log('0 passed, 0 failed, 1 skipped'); return; }
const scripts = ['theme', 'icons', 'skills', 'party', 'journal', 'help', 'settings', 'dungeons'].map((n) => path.join(__dirname, '../ui/thornswood-' + n + '.js'))
  .concat(require('../../tests/fixtures/esc-menu').paths).map(C.fileUrl);

const page = async function (sources, small, frontRule) {
  const results = [], sent = [], WORLD = [192, 96, 48];
  const yes = (what, ok, got) => results.push([what + (got === undefined ? '' : ' (' + JSON.stringify(got) + ')'), !!ok]);
  if (frontRule) {
    const style = document.createElement('style');
    style.textContent = frontRule; document.head.appendChild(style);
  }
  document.documentElement.style.background = 'rgb(' + WORLD + ')';
  window.skyrimPlatform = { sendMessage: (a, b) => sent.push(String(b)) };
  window.thornswoodNet = { say: () => {} };
  sources.forEach((url) => { (0, eval)(readText(url)); });
  const menu = window.thornswoodMenu;
  window.thornswoodSkills.setData(null, { panel: { creating: false, profession: 'smith', half: 'weaponsmith', class: 'warrior',
    changeChoices: { class: { used: 0, cost: 0 }, profession: { used: 0, cost: 0 } },
    identity: { name: 'Ada', profile: 41, race: 'Nord', created: Date.now(), trackedMs: 5400000, gold: 12, memberships: [], offices: [] } }, rows: [] });
  menu.open(); menu.openTab('identity');
  const root = document.getElementById('ts-menu'), body = root.querySelector('.panel > .body');
  const box = () => root.querySelector('.identity-picture').getBoundingClientRect();
  const same = (a, b, by) => a.every((v, i) => Math.abs(v - b[i]) <= (by || 0));
  const inside = (r) => [[r.left + 20, r.top + 20], [r.left + r.width / 2, r.top + r.height / 2], [r.right - 20, r.bottom - 20]];
  const holes = () => sent.filter((m) => /^menu:portrait open 41 /.test(m)).map((m) => m.split(' ').slice(3).map(Number));

  if (small) {
    menu.setPortrait(41, true);
    const spacer = document.createElement('div');
    // The row is never taller than the page has room for, so it is held to a height here to have a page that scrolls.
    root.querySelector('.cols.character').style.cssText = 'flex:none;height:280px';
    spacer.style.height = '600px'; body.appendChild(spacer);
    const before = box(), told = holes().length;
    body.scrollTop = 120;
    await new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok)));
    const now = box(), edge = body.getBoundingClientRect().top;
    yes('S1 the page scrolled under the window\'s head', now.top < edge && now.top < before.top, [now.top, edge]);
    const seen = await window.shownAt([[now.left + 60, edge + 20], [now.left + 60, edge - 6], [now.left + 60, now.bottom + 12]]);
    yes('S2 the hole goes with the picture', same(seen[0], WORLD), seen[0]);
    yes('S3 and stops at the edge of the page and under the picture', !same(seen[1], WORLD, 60) && !same(seen[2], WORLD, 60), seen.slice(1));
    const last = holes()[holes().length - 1];
    yes('S4 the front plugin is told where it is now', holes().length > told && Math.abs(last[1] - (now.top + now.height / 2) / innerHeight) < 0.001, last);
    return results;
  }

  const r = box(), around = [[r.left - 12, r.top + 60], [r.right + 8, r.top + 60], [r.left + 60, r.bottom + 12], [r.right + 60, r.bottom + 60], [40, 40], [innerWidth - 40, innerHeight / 2]];
  const panel = root.querySelector('.panel').getBoundingClientRect();
  around.push([panel.left, panel.top + 200], [panel.left + 300, panel.top], [panel.left + 300, panel.bottom - 1]);
  const closed = await window.shownAt(inside(r).concat(around));
  yes('H1 with no character to show, the box is the page\'s own', closed.slice(0, 3).every((c) => !same(c, WORLD, 60)), closed.slice(0, 3));
  menu.setPortrait(41, true);
  const live = await window.shownAt(inside(r).concat(around));
  yes(frontRule ? 'G1 under the game\'s own page the hole shows the world' : 'H2 while the character is live the hole shows the world, and nothing the menu paints',
    live.slice(0, 3).every((c) => same(c, WORLD)), live.slice(0, 3));
  yes(frontRule ? 'G2 and the window is still painted around it' : 'O1 the window, its border and the veil look as they do without a hole',
    around.every((p, i) => same(live[i + 3], closed[i + 3], 1) && !same(live[i + 3], WORLD, 20)), around.map((p, i) => [closed[i + 3], live[i + 3]]));
  if (frontRule) return results;
  yes('H3 the picture can still be dragged there', document.elementFromPoint(r.left + 100, r.top + 100) === root.querySelector('.identity-picture'));
  const pop = document.createElement('div');
  pop.className = 'menu-pop';
  pop.appendChild(document.createElement('div')); // an empty list is not shown
  pop.style.cssText = 'position:fixed;left:' + (r.left + 40) + 'px;top:' + (r.top + 40) + 'px;right:auto;width:120px;height:120px';
  root.querySelector('.panel').appendChild(pop);
  const over = (await window.shownAt([[r.left + 100, r.top + 100]]))[0];
  yes('L1 a list open over the picture is whole', !same(over, WORLD, 60), over);
  pop.remove();
  menu.setPortrait(41, false);
  const after = await window.shownAt(inside(r));
  yes('H4 and the hole is gone when the game stops showing them', after.every((c, i) => same(c, closed[i], 1)), after);
  return results;
};
// The first rule of skymp5-front/src/main.scss, which reaches every element on the page.
const FRONT = '*{margin:0;padding:0;box-sizing:border-box;user-select:none;border:none;background:none}';
const run = (seen, small, front) => C.evaluate(browser, '(()=>{' + C.readText + ';return (' + page.toString() + ')(' + JSON.stringify(scripts) + ',' + small + ',' + JSON.stringify(front) + ')})()', 60000, seen)
  .then((rows) => rows.forEach((row) => say(row[1], row[0])));
run({ width: 1920, height: 1080 }, false, '')
  .then(() => run({ width: 1280, height: 720 }, true, ''))
  .then(() => run({ width: 1920, height: 1080 }, false, FRONT))
  .then(() => console.log(passed + ' passed, ' + failed + ' failed'))
  .catch((e) => { console.error(e); process.exitCode = 1; });
