// test-4474-panel-scale.js
//
//     node game/tests/test-4474-panel-scale.js
//
// #4474: every panel scales with the screen, and with the one text size
// setting. On screens over 1080p the P panel, the notice board, a trade, the
// drop box and the rest stayed at their 1080p size while the skills panel and
// the journal scaled up, and there was no text size at all.
//
// WHAT THIS RUNS. A headless Chrome of this machine's (tests/chrome-audio.js
// finds it; CHROME names another), one blank page, and in it a frame the size
// of each screen. Into each frame go thornswood-bridge.js, thornswood-scale.js
// and one panel's own script, exactly as the game's page loads them; the
// panel is opened the way the front opens it, and its box is measured as
// Chrome draws it.
//
//   A. At 1920 by 1080 each box is drawn at its own size, centred.
//   B. At 2560 by 1440 and 3840 by 2160 each box takes the same share of the
//      screen as at 1920 by 1080. At 3440 by 1440 and 5120 by 1440 it is drawn
//      larger than its height alone asks for, and one that shows lists is laid
//      out wider. At 1280 by 720 it keeps its size and takes more of the screen
//      (#10372).
//   C. The text size: at 1920 by 1080, 130 draws everything in each box 1.3
//      times as big, and the box is laid out to stay on the screen.
//   D. The Settings panel offers the five sizes, and the front reads, writes
//      and hands over TextSize.
//
// Without a Chrome, A to C print SKIP. Run it against main's game/ui with
// UI=<that folder>: there is no thornswood-scale.js, and B and C fail.
//
// Read only.
'use strict';
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..', '..');
const UI = process.env.UI || path.join(ROOT, 'game', 'ui');
const CR = String.fromCharCode(13);
const read = (p) => fs.readFileSync(p, 'utf8').split(CR).join('');
const C = require(path.join(ROOT, 'tests', 'chrome-audio.js'));

let pass = 0, fail = 0, skip = 0;
// One line per check: what the page under test said (an error's stack, say)
// cannot start a line of its own. A line break is taken out, not turned into
// a space: a replace of "\n" with nothing is what CodeQL counts as making a
// value safe to log (js/log-injection), and a stack's lines start with spaces.
const oneLine = (s) => String(s).replace(/\r/g, '').replace(/\n/g, '');
function yes(what, cond, why) {
  what = oneLine(what); why = why ? oneLine(why) : why;
  if (cond) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what + (why ? '  (' + why + ')' : '')); }
}
function skipped(what) { skip++; console.log('SKIP  ' + what); }
function done() {
  console.log('');
  console.log(pass + ' passed, ' + fail + ' failed' + (skip ? ', ' + skip + ' skipped' : ''));
  process.exitCode = fail ? 1 : 0;
}

// How each panel is opened, as the front opens it (game/tests/test-1917-panel-keys.js has the same).
const PANELS = {
  'thornswood-party.js': 'thornswoodParty.open()',
  'thornswood-board.js': "thornswoodBoard.setData({ board: { hold: 'whiterun', x: 1, y: 2, z: 3, where: 'Whiterun', here: true, wall: [], jobs: [] } }); thornswoodBoard.open()",
  'thornswood-trade.js': 'thornswoodTrade.open()',
  'thornswood-box.js': "thornswoodBox.setData({ open: true, hold: 'whiterun', where: 'Whiterun', rows: [], pack: [], packGold: 5 })",
  'thornswood-help.js': 'thornswoodHelp.open()',
  'thornswood-settings.js': 'thornswoodSettings.open()',
  'thornswood-merchant.js': "thornswoodMerchant.setData({ open: true, trader: 'Belethor', offers: [] })",
  'thornswood-repair.js': 'thornswoodRepair.setData({ open: true, items: [] })',
  'thornswood-ride.js': "thornswoodRide.setData({ open: true, name: 'Horse', stable: 'Whiterun' }); thornswoodRide.open()",
  // Making a character, over the files it stands on.
  'thornswood-creation.js': 'thornswoodSkills.setData(null, { panel: ' + JSON.stringify(require('../../tests/fixtures/esc-character').creating(Date.now())) + ' }); thornswoodCreation.open()',
  // The door into a dungeon (#8088).
  'thornswood-dungeon.js': "thornswoodDungeon.setData({ open: true, name: 'Bleak Falls Barrow', tier: 2, tierWord: 'Tier 2', of: 4, enemies: 'Its enemies have a quarter more health and hit a tenth harder.', chests: 'Its chests hold 12 to 35 gold, and each fills again 45 minutes after it is opened.', inside: '2 other people are inside now, 1 of them from your party.', people: 2, party: 1, note: '' })",
  // The fishing panel: a catch, with its two buttons.
  'thornswood-fishing.js': "thornswoodFishing.setData({ open: true, stage: 'result', token: 'a', caught: true, text: 'Salmon \u00b7 9 lb \u00b7 +15 XP' })",
  // The carcass panel (#9215).
  'thornswood-carcass.js': "thornswoodCarcass.setData({ open: true, name: 'Sabre Cat', note: 'You field dress the Sabre Cat.', steps: [{ step: 'dress', label: 'Field dress', parts: [], done: true, empty: false, can: false }, { step: 'skin', label: 'Skin', parts: ['Sabre Cat Pelt'], done: false, empty: false, can: false, busy: true, ms: 2000, of: 4000 }, { step: 'harvest', label: 'Harvest', parts: ['Sabre Cat Tooth', 'Eye of Sabre Cat'], done: false, empty: false, can: false }, { step: 'butcher', label: 'Butcher', parts: [], done: false, empty: true, can: false }] })",
  // A stray in its den (#8109).
  'thornswood-pet.js': "thornswoodPet.setData({ open: true, title: 'A stray dog', lines: ['A stray dog has made its den here. It watches you, wary but not hostile.'], meets: [{ ok: true, text: 'You found it in tier 4 of Bleak Falls Barrow.' }, { ok: false, text: 'You carry 1 of the 3 pieces it wants.' }], note: '', buttons: [{ do: 'close', label: 'Leave' }, { do: 'tame', label: 'Tame', go: true, off: true }] })",
  // What a dungeon container or body holds (#8989).
  'thornswood-loot.js': "thornswoodLoot.setData({ open: true, title: 'Chest', rows: [{ id: 'g', desc: 'f:Skyrim.esm', name: 'Gold', count: 4 }, { id: 'i0', desc: '34cdd:Skyrim.esm', name: 'Bone meal', count: 2 }], note: '' })",
  // The board in a group's hall (#9838).
  'thornswood-hallboard.js': "thornswoodHallBoard.setData({ notes: [{ title: 'Hives', text: 'The north hives are full.', name: 'Aela', at: 1793016151000 }] })"
};
const SIZES = [[1920, 1080], [1280, 720], [2560, 1440], [3440, 1440], [5120, 1440], [3840, 2160]];

const scalePath = path.join(UI, 'thornswood-scale.js');
// Where each script is, for the page to read itself (tests/chrome-audio.js:
// nothing read from disk goes over the DevTools socket, CodeQL alert 334).
const sources = {
  bridge: C.fileUrl(path.join(UI, 'thornswood-bridge.js')),
  theme: C.fileUrl(path.join(UI, 'thornswood-theme.js')), icons: C.fileUrl(path.join(UI, 'thornswood-icons.js')),
  scale: fs.existsSync(scalePath) ? C.fileUrl(scalePath) : '',
  kit: C.fileUrl(path.join(UI, 'thornswood-kit.js')),
  panels: {}
};
for (const f of Object.keys(PANELS)) { sources.panels[f] = C.fileUrl(path.join(UI, f)); }
// What a panel needs in the page before it.
sources.under = { 'thornswood-creation.js': ['thornswood-skills.js'].concat(require('../../tests/fixtures/esc-menu').files).map((f) => C.fileUrl(path.join(UI, f))) };

/* The expression Chrome runs: every panel at every size and text size, each in a
   frame of its own, measured once drawn. */
function expression() {
  return C.readText + ';\n(' + (async function (AT, PANELS, SIZES) {
    var S = { bridge: readText(AT.bridge), scale: AT.scale ? readText(AT.scale) : '', theme: readText(AT.theme) + '\n' + readText(AT.icons), kit: readText(AT.kit), panels: {} };
    Object.keys(AT.panels).forEach(function (f) { S.panels[f] = readText(AT.panels[f]); });
    function frame(w, h) {
      return new Promise(function (ok) {
        var f = document.createElement('iframe');
        f.style.cssText = 'position:absolute;left:0;top:0;border:0;width:' + w + 'px;height:' + h + 'px';
        f.srcdoc = '<!DOCTYPE html><html><head><meta charset="utf-8"></head><body></body></html>';
        f.onload = function () { ok(f); };
        document.body.appendChild(f);
      });
    }
    function tick(win) { return new Promise(function (ok) { win.requestAnimationFrame(function () { win.requestAnimationFrame(ok); }); }); }
    var out = [];
    var files = Object.keys(PANELS);
    for (var i = 0; i < files.length; i++) {
      for (var j = 0; j < SIZES.length; j++) {
        for (var t = 0; t < 2; t++) {
          var text = t ? 130 : 100;
          if (text !== 100 && SIZES[j][0] !== 1920) { continue; }
          var f = await frame(SIZES[j][0], SIZES[j][1]);
          var win = f.contentWindow;
          var row = { file: files[i], w: SIZES[j][0], h: SIZES[j][1], text: text };
          try {
            win.skyrimPlatform = { sendMessage: function () {} };
            win.THORNSWOOD = { textSize: text };
            win.eval(S.bridge);
            win.eval(S.theme);
            if (S.scale) { win.eval(S.scale); }
            win.eval(S.kit);
            (AT.under[files[i]] || []).forEach(function (u) { win.eval(readText(u)); });
            win.eval(S.panels[files[i]]);
            win.eval(PANELS[files[i]]);
            await tick(win);
            var roots = win.document.body.children, box = null, root = null;
            for (var k = 0; k < roots.length; k++) {
              var p = roots[k].querySelector(':scope > .panel');
              if (p && win.getComputedStyle(roots[k]).display !== 'none') { box = p; root = roots[k]; break; }
            }
            if (!box) { row.err = 'no panel shown'; }
            else {
              var r = box.getBoundingClientRect();
              row.x = r.left; row.y = r.top; row.bw = r.width; row.bh = r.height;
              row.ow = box.offsetWidth; row.oh = box.offsetHeight;
            }
          } catch (e) { row.err = String(e && e.stack || e); }
          out.push(row);
          f.remove();
        }
      }
    }
    return out;
  }).toString() + ')(' + JSON.stringify(sources) + ',' + JSON.stringify(PANELS) + ',' + JSON.stringify(SIZES) + ')';
}

function near(a, b, slack) { return Math.abs(a - b) <= (slack || 2); }

async function main() {
  yes('thornswood-scale.js is in the game\'s page, after the bridge',
      /thornswood-bridge\.js"><\/script><script src="thornswood-scale\.js">/.test(read(path.join(UI, 'index.html'))));
  const exe = C.find() || (fs.existsSync('/opt/pw-browsers/chromium/chrome-linux/chrome') ? '/opt/pw-browsers/chromium/chrome-linux/chrome' : null);
  if (!exe) {
    ['A', 'B', 'C'].forEach((s) => skipped(s + ': no Chrome on this machine (CHROME names one)'));
  } else {
    const rows = await C.evaluate(exe, expression(), 180000);
    const at = (f, w, h, text) => rows.find((r) => r.file === f && r.w === w && r.h === h && r.text === text);
    for (const f of Object.keys(PANELS)) {
      const one = at(f, 1920, 1080, 100);
      if (!one || one.err) { yes(f + ' opens and draws a panel', false, one ? one.err : 'not run'); continue; }
      yes('A ' + f + ' at 1920 by 1080 is drawn at its own size, ' + Math.round(one.ow) + ' by ' + Math.round(one.oh) + ', centred',
          near(one.bw, one.ow) && near(one.bh, one.oh) && near(one.x + one.bw / 2, 960) && near(one.y + one.bh / 2, 540));
      for (const [w, h] of SIZES.slice(1)) {
        const r = at(f, w, h, 100);
        if (!r || r.err) { yes('B ' + f + ' at ' + w + ' by ' + h + ' draws', false, r ? r.err : 'not run'); continue; }
        // Larger by the root of how much wider than 16:9 the screen is, 1.25 at most, never under the
        // size it was laid out in, and never past the 36 pixels its thorns take on each side.
        const wider = Math.max(1, w * 1080 / (h * 1920));
        const asked = Math.max(1, Math.min(w / 1920, h / 1080) * Math.min(Math.sqrt(wider), 1.25));
        const s = Math.min(asked, w / (r.ow + 72), h / (r.oh + 72));
        const wide = Math.max(1, Math.min(w / asked / 1920, 1.7)), roomW = w / asked - 72, roomH = h / asked - 72;
        const laid = (near(r.ow, one.ow) || near(r.ow, Math.min(one.ow * wide, roomW), 4)) &&
          (near(r.oh, Math.min(one.oh, roomH), 3) || r.ow > one.ow + 2 && r.oh < one.oh);
        yes('B ' + f + ' at ' + w + ' by ' + h + ' is drawn ' + s.toFixed(3) + ' times its size (' + Math.round(r.bw) + ' by ' + Math.round(r.bh) + '), centred',
            laid && near(r.bw, r.ow * s, 3) && near(r.bh, r.oh * s, 3) && near(r.x + r.bw / 2, w / 2) && near(r.y + r.bh / 2, h / 2),
            Math.round(r.bw) + 'x' + Math.round(r.bh) + ', laid out ' + r.ow + 'x' + r.oh + ' for ' + one.ow + 'x' + one.oh);
      }
      const big = at(f, 1920, 1080, 130);
      if (!big || big.err) { yes('C ' + f + ' at text size 130 draws', false, big ? big.err : 'not run'); continue; }
      yes('C ' + f + ' at text size 130 is drawn 1.3 times what it is laid out at, inside the screen',
          near(big.bw, big.ow * 1.3, 3) && near(big.bh, big.oh * 1.3, 3) && big.ow <= one.ow + 2 && big.x >= 23 && big.y >= 23 &&
          big.x + big.bw <= 1920 - 23 && big.y + big.bh <= 1080 - 23,
          Math.round(big.bw) + 'x' + Math.round(big.bh) + ' at ' + Math.round(big.x) + ',' + Math.round(big.y));
    }
  }

  const settings = read(path.join(UI, 'thornswood-settings.js'));
  const front = read(path.join(ROOT, 'game', 'plugins', 'thornswood-front.js'));
  yes('D the Settings panel offers the text sizes and asks the front to set TextSize',
      /\['Scale', 'TextSize', \[\[85, 'Small'\], \[100, 'Normal'\], \[115, 'Large'\], \[130, 'Larger'\], \[150, 'Largest'\]\]/.test(settings) && /tell\('set ' \+ what\)/.test(settings));
  yes('D the front offers 85, 100, 115, 130 and 150, reads TextSize, and anything else is 100',
      /const TEXT_SIZE_CHOICES = \[85, 100, 115, 130, 150\];/.test(front) && /iniNumber\(text, 'TextSize', 100\)/.test(front) &&
      /TEXT_SIZE_CHOICES\.indexOf\(v\) >= 0 \? v : 100/.test(front));
  yes('D the front writes TextSize from the panel, 100 taking its line out',
      /name === 'TextSize'/.test(front) && /changes = \[\[name, v === 100 \? null : String\(v\)\]\];/.test(front));
  yes('D the front hands the page textSize and has every panel fitted again',
      /c\.textSize=' \+ TEXT_SIZE/.test(front) && /window\.thornswoodScale\.settings\(\)/.test(front) &&
      (front.match(/textSize: TEXT_SIZE/g) || []).length === 3);
  const scale = fs.existsSync(scalePath) ? read(scalePath) : '';
  // A size in vw or vh inside a box is wrong by the scale (thornswood-scale.js, THE SCREEN IN A BOX'S OWN PIXELS).
  // The loot box goes out for the game's own menus (#10249); the character choice's own size is in #10377.
  const plain = fs.readdirSync(UI).filter((f) => /^thornswood-(?!loot|select).*\.js$/.test(f)).filter((f) =>
    read(path.join(UI, f)).split('\n').some((l) => /\.panel\{/.test(l) && /[^,]\b\d+v[wh]\b/.test(l.replace(/var\(--s[wh],100v[wh]\)/g, ''))));
  yes('D no box says its own size in vw or vh', !plain.length, plain.join(', '));
  yes('D the page\'s choices are the front\'s', /var TEXT_CHOICES = \[85, 100, 115, 130, 150\];/.test(scale));
  done();
}

main().catch((e) => { yes('the harness ran', false, e && e.stack || e); done(); });
