'use strict';
/*
  test-10431-real-clicks.js

  The point step of the real game run (#10431), and the run that uses it,
  tests/real-client/menu-clicks.json. Everything of the list from the mouse on
  (point, click and the page steps between) runs here through the real plugin,
  game/plugins/thornswood-test.js, against the real pages in the page the game
  draws them in. What stands in is the game's arrow: it goes 1.8 pixels for one
  of Windows' steps, as at 3440 x 1440, and stops at the edges.

    A  the list's own clicks all pass, on its own steps and names
    B  the question about forgetting is answered with Keep, never Forget
    C  a click that lands beside its button is said to have missed
    D  something lying over the button keeps the step from passing

      node tests/test-10431-real-clicks.js
*/
const fs = require('fs');
const path = require('path');
const C = require('./chrome-audio');
const page = require('./fixtures/game-page');
const who = require('./fixtures/esc-character');

let passed = 0, failed = 0;
function yes(what, ok, why) {
  if (ok) { passed++; } else { failed++; }
  console.log(((ok ? 'PASS  ' : 'FAIL  ') + what + (ok || !why ? '' : ' (' + why + ')')).replace(/[\r\n]+/g, ' '));
}
const exe = C.find();
if (!exe) { console.log('SKIP  no Chrome on this machine (CHROME names one)'); console.log('0 passed, 0 failed'); return; }

const plugin = fs.readFileSync(path.join(__dirname, '..', 'game', 'plugins', 'thornswood-test.js'), 'utf8');
const list = JSON.parse(fs.readFileSync(path.join(__dirname, 'real-client', 'menu-clicks.json'), 'utf8')).steps;
const mine = who(Date.now());
const S = function (v) { return JSON.stringify(v); };

const expression = C.readText + ';(' + (async function (sources, css, plugin, list, mine) {
  var texts = sources.map(readText), out = { errors: [] };
  var f = document.createElement('iframe');
  f.style.cssText = 'position:absolute;left:0;top:0;border:0;width:3440px;height:1440px';
  f.srcdoc = '<!DOCTYPE html><html><head><meta charset="utf-8"><style>' + css + '</style></head><body><div id="root"></div></body></html>';
  await new Promise(function (ok) { f.onload = ok; document.body.appendChild(f); });
  var win = f.contentWindow, doc = win.document;
  win.addEventListener('error', function (e) { out.errors.push(e.message); });
  var said = [], heard = null;
  win.skyrimPlatform = { sendMessage: function () { var a = [].slice.call(arguments); said.push(a.join(' ')); if (heard) heard(a); } };
  win.THORNSWOOD = { textSize: 100 };
  win.THORNSWOOD_SELECT = { front: true, intro: false, slots: 3, last: 41, spare: 7, characters: [{ profileId: 41, name: 'Corvus Aldaine', where: 'Riften' }, { profileId: 42, name: 'Selene Varo', where: 'Whiterun' }] };
  texts.forEach(function (t) { win.eval(t); });
  win.thornswoodNet = { say: function () { return true; } };
  win.thornswoodParty.setData(mine.party); win.thornswoodSkills.setData(null, { panel: mine });

  // The game's arrow, and what Windows' mouse does to it.
  var arrow = { x: 1700, y: 700 };
  function send(type, buttons) {
    var on = doc.elementFromPoint(arrow.x, arrow.y) || doc.documentElement;
    on.dispatchEvent(new win.MouseEvent(type, { bubbles: true, cancelable: true, detail: 1, clientX: arrow.x, clientY: arrow.y, buttons: buttons }));
    return on;
  }
  // The plugin over a run of these steps, until its end ask.
  function run(steps, off) {
    return new Promise(function (ok) {
      var files = {}, on = {}, clock = Date.now(), lines = [], moves = 0;
      files['Data/Platform/thornswood-test-run.json'] = JSON.stringify({ id: 'r', steps: steps });
      files['../Profile/dev-allowed.txt'] = 'yes';
      window.Thornswood = { whoseGame: function () { return true; } }; // tests/test-5197-real-client.js holds the check itself
      function answer(row) {
        if (row.do === 'move') {
          moves++;
          arrow.x = Math.max(0, Math.min(3439, Math.round(arrow.x + row.arg.dx * 1.8)));
          arrow.y = Math.max(0, Math.min(1439, Math.round(arrow.y + row.arg.dy * 1.8)));
          send('mousemove', 0);
        }
        if (row.do === 'click') {
          arrow.x += off || 0;
          var a = send('mousedown', 1), b = send('mouseup', 0);
          if (a === b) { send('click', 0); if (b.closest && b.closest('button')) b.closest('button').focus(); }
        }
        files['Data/Platform/thornswood-test-ack.txt'] = JSON.stringify({ n: row.n, ok: true, note: '' });
        if (row.do === 'end') { clearInterval(timer); heard = null; ok({ lines: lines, moves: moves }); }
      }
      var fakeFs = {
        readFileSync: function (p) { if (!(p in files)) throw new Error('ENOENT ' + p); return files[p]; },
        writeFileSync: function (p, t) { files[p] = String(t); },
        unlinkSync: function (p) { delete files[p]; },
        appendFileSync: function (p, t) {
          String(t).split('\n').filter(Boolean).forEach(function (l) { var row = JSON.parse(l); lines.push(row); if (row.t === 'ask') setTimeout(answer, 0, row); });
        }
      };
      var sp = {
        on: function (n, fn) { (on[n] = on[n] || []).push(fn); }, once: function (n, fn) { if (n === 'tick') fn(); }, printConsole: function () {}, getPlatformVersion: function () { return 't'; }, storage: {},
        browser: { executeJavaScript: function (src) { win.eval(src); } }, Game: { getPlayer: function () { return null; } }
      };
      heard = function (a) { if (a[0] === 'thornswood-test') (on.browserMessage || []).forEach(function (fn) { fn({ arguments: a }); }); };
      var D = { now: function () { return clock; }, parse: Date.parse };
      new Function('skyrimPlatform', 'require', 'Date', plugin)(sp, function (n) { if (n === 'fs') return fakeFs; throw new Error(n); }, D);
      if (!on.tick) { ok({ lines: lines, moves: 0, idle: true }); return; }
      // The clock runs ten times as fast as this machine's, but for the page's own frames.
      var timer = setInterval(function () { clock += 100; (on.tick || []).forEach(function (fn) { fn(); }); }, 10);
    });
  }
  function part(task) { return list.filter(function (s) { return s.task === task && s.do !== 'key' && s.do !== 'wait' && !/__ts10431|isOpen/.test(s.js || ''); }).map(function (s) { return Object.assign({}, s, { timeout: 200000 }); }).concat([{ do: 'end' }]); }
  out.choice = await run(part('10431-choice'));
  out.forgot = said.filter(function (l) { return /select:forget /.test(l); });
  out.over = doc.querySelector('#ts-select .forgetbox').classList.contains('on');
  doc.getElementById('ts-select').remove();
  win.thornswoodMenu.open();
  out.esc = await run(part('10431-esc'));
  // C and D, on the Esc menu's first tab.
  var tab = "document.querySelector('#ts-menu .group-nav button')";
  out.missed = await run([{ do: 'point', el: tab, side: 'right', timeout: 200000 }, { do: 'click' }, { do: 'page', js: 'window.__tsPoint.clicked()', timeout: 3000 }, { do: 'end' }], 40);
  var lid = doc.createElement('div'); lid.textContent = 'a lid'; lid.style.cssText = 'position:fixed;inset:0;z-index:2147483647'; doc.body.appendChild(lid);
  out.covered = await run([{ do: 'point', el: tab, timeout: 20000 }, { do: 'end' }]);
  lid.remove();
  out.none = await run([{ do: 'point', el: "document.querySelector('.not-there')", timeout: 3000 }, { do: 'end' }]);
  return out;
}).toString() + ')(' + [page.addresses(), page.css, plugin, list, mine].map(S).join(',') + ')';

function steps(r) { return r.lines.filter(function (l) { return l.t === 'step'; }); }
function bad(r) { return steps(r).filter(function (s) { return !s.ok; }).map(function (s) { return s.i + ' ' + s.do + ': ' + s.note; }).join(' | '); }
C.evaluate(exe, expression, 120000).then(function (r) {
  const points = function (x) { return x.lines.filter(function (l) { return l.t === 'point'; }); };
  yes('A  the choice page: Delete on four sides and Keep each time, one click each', points(r.choice).length === 8 && !bad(r.choice), bad(r.choice));
  yes('B  Keep answered every time and nobody was forgotten', !r.over && r.forgot.length === 0, r.forgot.join(' '));
  yes('A  the Esc menu: six tabs, one click each', points(r.esc).length === 6 && !bad(r.esc), bad(r.esc));
  const each = Math.max.apply(null, points(r.choice).concat(points(r.esc)).map(function (p) { return p.moves; }));
  yes('A  the mouse gets there in a few moves (' + each + ' at most)', each > 0 && each <= 12);
  yes('A  every point is written with the window it was in', points(r.esc).every(function (p) { return p.w === 3440 && p.h === 1440 && p.label; }));
  yes('A  each click says what it hit and how long until it was drawn', steps(r.esc).filter(function (s) { return /^the click landed on ".+" at \d+,\d+, drawn \d+ ms/.test(s.note); }).length === 6);
  yes('C  a click beside the button is said to have missed it', /!the click missed .+ and landed on /.test(bad(r.missed)), bad(r.missed));
  yes('D  with something over the button the step fails and names it', /did not get onto ".+" at \d+,\d+ .*on "a lid"/.test(bad(r.covered)), bad(r.covered));
  yes('   and with no such button it says so', /no such thing to point at/.test(bad(r.none)), bad(r.none));
  yes('no script stopped', !r.errors.length, r.errors.slice(0, 3).join(' | '));
  console.log(passed + ' passed, ' + failed + ' failed');
  process.exitCode = failed ? 1 : 0;
}, function (e) { console.log('FAIL  the page did not run: ' + e.message); console.log(passed + ' passed, ' + (failed + 1) + ' failed'); process.exitCode = 1; });
