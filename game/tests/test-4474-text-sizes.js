// test-4474-text-sizes.js
//
//     node game/tests/test-4474-text-sizes.js
//
// #4474, its second half: every word on the game's panels can be read. Some
// text was 10.5 to 11 pixels, faint text was under the 4.5 to 1 small text
// needs, the party strip said "in the same room" by colour alone, inputs had
// no names, and the friend switches read Text and Name without saying what
// they switch.
//
// WHAT THIS RUNS.
//
//   A. Every game/ui script, read: no font size under 12 pixels.
//   B. Every input, select and textarea a script writes as markup has a
//      name (aria-label), or sits inside its <label>.
//   C. In a headless Chrome of this machine's (tests/chrome-audio.js finds it;
//      CHROME names another), each panel opened at 1920 by 1080 as the front
//      opens it, with rows in it, and every word it draws measured as Chrome
//      draws it: at least 12 pixels, and at least 4.5 to 1 against its box,
//      worked out over both a black and a white world behind, so a box that
//      lets the world through is held to the worst of it. What is disabled
//      (disabled or aria-disabled) is left out, as WCAG leaves it out, and so
//      is text drawn straight on the world with no box (the party strip, the
//      microphone), whose contrast is the world's and which carries a shadow.
//      Every input, select and textarea drawn has a name.
//   D. The friend switches say what they switch, and the party strip says
//      "same room" in words beside the distance, not only in green.
//
// Without a Chrome, C and D print SKIP. Run it against another game/ui with
// UI=<that folder>.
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

const SCRIPTS = fs.readdirSync(UI).filter((f) => /^thornswood-.*\.js$/.test(f)).sort();
const SMALLEST = 12;

// ------------------------------------------------------------- A. the sizes
for (const f of SCRIPTS) {
  const src = read(path.join(UI, f));
  const small = [];
  const re = /font(?:-size)?\s*:[^;'"}]*?(\d+(?:\.\d+)?)px/g;
  let m;
  while ((m = re.exec(src))) {
    // So much over the size picked in Settings, which is never under 12 itself.
    if (/calc\(+var\(--size\) \+ [\d.]+px$/.test(m[0])) { continue; }
    if (Number(m[1]) < SMALLEST) { small.push(src.slice(0, m.index).split('\n').length + ': ' + m[0]); }
  }
  yes('A ' + f + ' sets no text under ' + SMALLEST + ' pixels', small.length === 0, small.join(', '));
}

// ------------------------------------------------------------- B. the names
for (const f of SCRIPTS) {
  const src = read(path.join(UI, f));
  const bare = [];
  const re = /<(input|select|textarea)\b[^>]*>/g;
  let m;
  while ((m = re.exec(src))) {
    if (/aria-label(ledby)?=/.test(m[0])) { continue; }
    // Inside its own <label>: the label's text names it.
    const before = src.slice(Math.max(0, m.index - 200), m.index);
    if (/<label\b[^>]*>[^<]*$/.test(before)) { continue; }
    bare.push(src.slice(0, m.index).split('\n').length + ': ' + m[0].slice(0, 60));
  }
  if (/<(input|select|textarea)\b/.test(src)) {
    yes('B ' + f + ' names every input it writes', bare.length === 0, bare.join(', '));
  }
}

// ------------------------------------------- C and D. drawn, as Chrome draws it
/* How each panel is opened, as the front opens it, with rows to draw. */
const OPEN = {
  'thornswood-party.js': "thornswoodParty.setData({ me: 1000, offer: { kind: 'party', name: 'Ingrid' }, party: [{ name: 'Aldric', me: true, on: true, leader: true }, { name: 'Sera', on: true }, { name: 'Bjorn', on: false }], together: 1, bonus: 10, friends: [{ p: 1001, name: 'Sera', on: true, party: true }, { p: 1002, name: 'Bjorn', on: true, textOff: true, nameOff: true }, { p: 1003, name: 'Hilde', on: false, muted: true }] }); thornswoodParty.open()",
  'thornswood-party.js strip': "window.thornswoodVoice = { who: function () { return { 1000: { name: 'Aldric', pos: [0, 0, 0], angleZ: 0, cell: 7 }, 1001: { name: 'Sera', pos: [0, 700, 0], cell: 7 }, 1002: { name: 'Bjorn', pos: [70000, 0, 0], cell: 8 } }; } }; thornswoodParty.setData({ me: 1000, party: [{ name: 'Aldric', me: true, on: true }, { name: 'Sera', on: true }, { name: 'Bjorn', on: true }], friends: [] }); thornswoodParty.setWhere([{ n: 'Sera', id: 1001 }, { n: 'Bjorn', id: 1002 }], true)",
  'thornswood-board.js': "thornswoodBoard.setData({ board: { hold: 'whiterun', x: 1, y: 2, z: 3, where: 'Whiterun', here: true, wall: [], jobs: [], dests: [{ hold: 'riften', where: 'Riften' }] } }); thornswoodBoard.open()",
  'thornswood-trade.js': "thornswoodTrade.setData({ open: true, offerVersion: 'a'.repeat(48), them: 'Ingrid', pack: [{ n: 'Iron Sword', c: 3 }], mine: [{ n: 'Iron Dagger', c: 1 }], myGold: 40, iAgreed: false, theirs: [{ n: 'Salt Pile', c: 5 }], theirGold: 25, theyAgreed: true })",
  'thornswood-box.js': "thornswoodBox.setData({ open: true, hold: 'whiterun', where: 'Whiterun', rows: [], pack: [{ mark: 'aa', what: 'Leek', count: 2 }], packGold: 5 })",
  'thornswood-help.js': 'thornswoodHelp.open()',
  'thornswood-settings.js': 'thornswoodSettings.open()',
  'thornswood-merchant.js': "thornswoodMerchant.setData({ open: true, trader: 'Belethor', offers: [] })",
  'thornswood-repair.js': 'thornswoodRepair.setData({ open: true, items: [] })',
  'thornswood-ride.js': "thornswoodRide.setData({ open: true, name: 'Horse', stable: 'Whiterun' }); thornswoodRide.open()",
  'thornswood-maneuvers.js': "thornswoodManeuvers.setRows([{ key: 'cover', name: 'Cover', stamina: 20, ready: true }, { key: 'rally', name: 'Rally', stamina: 40, ready: false }], '9'); thornswoodManeuvers.open()",
  'thornswood-treat.js': 'thornswoodTreat.setData({ open: true, needs: [] })',
  'thornswood-preserve.js': 'thornswoodPreserve.setData({ open: true, may: true, salt: 2, wood: 1, fire: true, perWood: 5, rows: [] })',
  'thornswood-furniture.js': 'thornswoodFurniture.setData({ open: true, rows: [] })',
  'thornswood-ship.js': "thornswoodShip.setData({ open: true, mode: 'dock', port: { key: 'solitude', name: 'Solitude docks' }, holds: [], incoming: [], charter: { may: true, why: '' }, pack: [], people: [] })",
  'thornswood-stall.js': "thornswoodStall.setData({ open: true, id: 'whiterun-6b0b6', place: 'Whiterun', free: false, mine: true, keeperHere: true, officer: false, lines: [], max: 24, said: '', pack: [{ base: '13982', mark: 'aa', count: 2, what: 'Iron Sword' }], found: [{ base: '13983', name: 'Leek' }], lapseDays: 14 })",
  // The door into a dungeon (#8088): the server's view, with open, opens it.
  'thornswood-dungeon.js': "thornswoodDungeon.setData({ open: true, name: 'Bleak Falls Barrow', tier: 2, tierWord: 'Tier 2', of: 4, enemies: 'Its enemies have a quarter more health and hit a tenth harder.', chests: 'Its chests hold 12 to 35 gold, and each fills again 45 minutes after it is opened.', inside: '2 other people are inside now, 1 of them from your party.', people: 2, party: 1, note: '' })",
  // The fishing panel: a catch, with its two buttons.
  'thornswood-fishing.js': "thornswoodFishing.setData({ open: true, stage: 'result', token: 'a', caught: true, text: 'Salmon \u00b7 9 lb \u00b7 +15 XP' })",
  // The carcass panel (#9215): a step under way, its bar half full.
  'thornswood-carcass.js': "thornswoodCarcass.setData({ open: true, name: 'Sabre Cat', note: 'You field dress the Sabre Cat.', steps: [{ step: 'dress', label: 'Field dress', parts: [], done: true, empty: false, can: false }, { step: 'skin', label: 'Skin', parts: ['Sabre Cat Pelt'], done: false, empty: false, can: false, busy: true, ms: 2000, of: 4000 }, { step: 'harvest', label: 'Harvest', parts: ['Sabre Cat Tooth', 'Eye of Sabre Cat'], done: false, empty: false, can: false }, { step: 'butcher', label: 'Butcher', parts: [], done: false, empty: true, can: false }] })",
  // A stray in its den (#8109).
  // The board in a group's hall (#9838).
  'thornswood-hallboard.js': "thornswoodHallBoard.setData({ notes: [{ title: 'Hives', text: 'The north hives are full.', name: 'Aela', at: 1793016151000 }] })",
  'thornswood-pet.js': "thornswoodPet.setData({ open: true, title: 'A stray dog', lines: ['A stray dog has made its den here. It watches you, wary but not hostile.'], meets: [{ ok: true, text: 'You found it in tier 4 of Bleak Falls Barrow.' }, { ok: false, text: 'You carry 1 of the 3 pieces it wants.' }], note: '', buttons: [{ do: 'close', label: 'Leave' }, { do: 'tame', label: 'Tame', go: true, off: true }] })",
  // What a dungeon container or body holds (#8989).
  'thornswood-loot.js': "thornswoodLoot.setData({ open: true, title: 'Chest', rows: [{ id: 'g', desc: 'f:Skyrim.esm', name: 'Gold', count: 4 }, { id: 'i0', desc: '34cdd:Skyrim.esm', name: 'Bone meal', count: 2 }], note: '' })",
  'thornswood-afk.js': 'thornswoodAfk.ask(60)'
};
// Making a character, a step at a time, and every page of the Esc menu a person without staff rights has,
// each over the files it stands on.
const WHO = require('../../tests/fixtures/esc-character');
const MENU = require('../../tests/fixtures/esc-menu').files;
const show = (view) => 'thornswoodSkills.setData(null, { panel: ' + JSON.stringify(view) + ' });';
const step = (n) => ";document.querySelectorAll('#ts-creation .side button')[" + n + "].click()";
[0, 1, 2, 3, 4].forEach((n) => { OPEN['thornswood-creation.js step ' + n] = show(WHO.creating(Date.now())) + 'thornswoodCreation.open()' + step(n); });
{
  const view = WHO(Date.now()), m = require('../../tests/fixtures/esc-pages')();
  m.show('identity', {});
  const halves = 'var v=' + JSON.stringify({ party: view.party, members: view.members, journal: view.journal, events: view.events }) +
    ';thornswoodParty.setData(v.party);thornswoodParty.setMembers(v.members);thornswoodJournal.setData({friends:v.party.friends});thornswoodJournal.setJournals(v.journal);thornswoodMenu.setEvents(v.events);';
  m.tabs().forEach((t) => { OPEN['thornswood-menu.js ' + t] = show(view) + halves + "thornswoodMenu.open();thornswoodMenu.openTab('" + t + "')"; });
}
const UNDER = {
  'thornswood-creation.js': ['thornswood-skills.js'].concat(MENU),
  'thornswood-menu.js': ['thornswood-skills.js', 'thornswood-party.js', 'thornswood-journal.js', 'thornswood-help.js', 'thornswood-settings.js'].concat(MENU.filter((f) => f !== 'thornswood-menu.js'))
};
// Where each script is, for the page to read itself (tests/chrome-audio.js:
// nothing read from disk goes over the DevTools socket, CodeQL alert 334).
const sources = { bridge: C.fileUrl(path.join(UI, 'thornswood-bridge.js')), theme: C.fileUrl(path.join(UI, 'thornswood-theme.js')), icons: C.fileUrl(path.join(UI, 'thornswood-icons.js')), kit: C.fileUrl(path.join(UI, 'thornswood-kit.js')), panels: {}, under: {} };
for (const f of Object.keys(UNDER)) { sources.under[f] = UNDER[f].map((u) => C.fileUrl(path.join(UI, u))); }
for (const k of Object.keys(OPEN)) { const f = k.split(' ')[0]; sources.panels[f] = C.fileUrl(path.join(UI, f)); }

function expression() {
  return C.readText + ';\n(' + (async function (AT, OPEN) {
    var S = { bridge: readText(AT.bridge), theme: readText(AT.theme) + '\n' + readText(AT.icons), kit: readText(AT.kit), panels: {} };
    Object.keys(AT.panels).forEach(function (f) { S.panels[f] = readText(AT.panels[f]); });
    function frame() {
      return new Promise(function (ok) {
        var f = document.createElement('iframe');
        f.style.cssText = 'position:absolute;left:0;top:0;border:0;width:1920px;height:1080px';
        f.srcdoc = '<!DOCTYPE html><html><head><meta charset="utf-8"></head><body></body></html>';
        f.onload = function () { ok(f); };
        document.body.appendChild(f);
      });
    }
    function tick(win) { return new Promise(function (ok) { win.requestAnimationFrame(function () { win.requestAnimationFrame(ok); }); }); }
    function rgba(s) {
      var m = /rgba?\(([^)]*)\)/.exec(s || '');
      if (!m) { return null; }
      var p = m[1].split(/[ ,/]+/).filter(Boolean).map(Number);
      return [p[0], p[1], p[2], p.length > 3 ? p[3] : 1];
    }
    function lum(c) {
      function f(v) { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }
      return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]);
    }
    function ratio(a, b) { var x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); }
    function over(top, under) { var a = top[3]; return [0, 1, 2].map(function (i) { return top[i] * a + under[i] * (1 - a); }); }
    var out = [];
    var keys = Object.keys(OPEN);
    for (var k = 0; k < keys.length; k++) {
      var f = await frame(), win = f.contentWindow, row = { panel: keys[k], words: [], bare: [], buttons: [] };
      try {
        win.skyrimPlatform = { sendMessage: function () {} };
        win.THORNSWOOD = {};
        win.eval(S.bridge);
        win.eval(S.theme);
        win.eval(S.kit);
        (AT.under[keys[k].split(' ')[0]] || []).forEach(function (u) { win.eval(readText(u)); });
        win.eval(S.panels[keys[k].split(' ')[0]]);
        win.eval(OPEN[keys[k]]);
        await tick(win);
        var fields = win.document.querySelectorAll('input,select,textarea');
        for (var i = 0; i < fields.length; i++) {
          var el = fields[i];
          if (!el.getClientRects().length || el.type === 'hidden') { continue; }
          var named = el.getAttribute('aria-label') || el.getAttribute('aria-labelledby') ||
            (el.id && win.document.querySelector('label[for="' + el.id + '"]')) || el.closest('label');
          if (!named) { row.bare.push(el.outerHTML.slice(0, 90)); }
        }
        var bs = win.document.querySelectorAll('button[data-do]');
        for (var j = 0; j < bs.length; j++) { row.buttons.push([bs[j].getAttribute('data-do'), bs[j].textContent]); }
        var all = win.document.body.querySelectorAll('*');
        for (var n = 0; n < all.length; n++) {
          var e = all[n], own = '';
          for (var c = 0; c < e.childNodes.length; c++) { if (e.childNodes[c].nodeType === 3) { own += e.childNodes[c].nodeValue; } }
          own = own.trim();
          if (!own || !e.getClientRects().length) { continue; }
          var cs = win.getComputedStyle(e);
          if (cs.visibility === 'hidden') { continue; }
          var shown = true, op = 1, chain = [];
          for (var a = e; a && a.nodeType === 1; a = a.parentElement) {
            var s = win.getComputedStyle(a);
            if (s.display === 'none') { shown = false; break; }
            op *= Number(s.opacity);
            var bg = rgba(s.backgroundColor);
            if (bg && bg[3] > 0) { chain.push(bg); }
            // A window drawn as a gradient: its lightest end, where light words read worst.
            var ends = (s.backgroundImage.match(/rgba?\([^)]*\)/g) || []).map(rgba).sort(function (x, y) { return lum(y) - lum(x); });
            if (ends.some(function (c) { return c[3] < 0.5; })) { ends = []; }
            if (ends.length && s.backgroundSize === 'auto') { chain.push(ends[0]); }
          }
          if (!shown) { continue; }
          var worst = 99;
          [[0, 0, 0, 1], [255, 255, 255, 1]].forEach(function (back) {
            var under = back;
            for (var q = chain.length - 1; q >= 0; q--) { under = over(chain[q], under); }
            var t = rgba(cs.color);
            worst = Math.min(worst, ratio(over([t[0], t[1], t[2], t[3] * op], under), under));
          });
          row.words.push({
            text: own.slice(0, 40), px: parseFloat(cs.fontSize), cr: Math.round(worst * 100) / 100,
            off: !!e.closest('[aria-disabled="true"],:disabled'), world: chain.length === 0,
            what: e.tagName.toLowerCase() + (typeof e.className === 'string' && e.className.trim() ? '.' + e.className.trim().split(/\s+/).join('.') : '')
          });
        }
      } catch (err) { row.err = String(err && err.stack || err); }
      out.push(row);
      f.remove();
    }
    return out;
  }).toString() + ')(' + JSON.stringify(sources) + ',' + JSON.stringify(OPEN) + ')';
}

async function main() {
  const exe = C.find() || (fs.existsSync('/opt/pw-browsers/chromium/chrome-linux/chrome') ? '/opt/pw-browsers/chromium/chrome-linux/chrome' : null);
  if (!exe) {
    ['C', 'D'].forEach((s) => skipped(s + ': no Chrome on this machine (CHROME names one)'));
    done();
    return;
  }
  const rows = await C.evaluate(exe, expression(), 180000);
  for (const r of rows) {
    if (r.err) { yes('C ' + r.panel + ' opens and draws', false, r.err.split('\n')[0]); continue; }
    yes('C ' + r.panel + ' draws words to measure (' + r.words.length + ')', r.words.length > 0);
    const small = r.words.filter((w) => w.px < SMALLEST);
    yes('C ' + r.panel + ': every word is at least ' + SMALLEST + ' pixels', small.length === 0,
        small.slice(0, 4).map((w) => w.what + ' "' + w.text + '" ' + w.px + 'px').join('; '));
    const faint = r.words.filter((w) => !w.off && !w.world && w.cr < 4.5);
    yes('C ' + r.panel + ': every word reads at 4.5 to 1 or better on its box', faint.length === 0,
        faint.slice(0, 4).map((w) => w.what + ' "' + w.text + '" ' + w.cr).join('; '));
    yes('C ' + r.panel + ': every input, select and textarea drawn has a name', r.bare.length === 0, r.bare.join('; '));
  }

  const party = rows.find((r) => r.panel === 'thornswood-party.js');
  const said = (verb) => (party ? party.buttons : []).filter((b) => b[0] === verb).map((b) => b[1]);
  yes('D the voice switch says it is the voice: ' + said('mute').join(', '),
      said('mute').length > 0 && said('mute').every((t) => /^(Mute|Unmute) Voice$/.test(t)));
  yes('D the text switch says it is their text: ' + said('mtext').join(', '),
      said('mtext').length > 0 && said('mtext').every((t) => /^(Hide|Show) Text$/.test(t)) &&
      said('mtext').indexOf('Show Text') >= 0);
  yes('D the name switch says it is their name: ' + said('mname').join(', '),
      said('mname').length > 0 && said('mname').every((t) => /^(Hide|Show) Name$/.test(t)) &&
      said('mname').indexOf('Show Name') >= 0);
  const strip = rows.find((r) => r.panel === 'thornswood-party.js strip');
  const stripWords = strip ? strip.words.map((w) => w.text).join(' | ') : '';
  yes('D the party strip says "same room" beside the distance for somebody in your room (' + stripWords + ')',
      /10 m, same room/.test(stripWords));
  // Bjorn stands in another place (#9542): his coordinates are not comparable
  // with Aldric's, so the strip names him as elsewhere and gives no distance.
  yes('D and not for somebody in another place, who is elsewhere with no distance',
      /Bjorn \| Elsewhere/.test(stripWords) && !/km/.test(stripWords));
  done();
}

main().catch((e) => { yes('the harness ran', false, e && e.stack || e); done(); });
