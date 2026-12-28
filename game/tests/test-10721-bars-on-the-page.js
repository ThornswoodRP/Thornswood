// test-10721-bars-on-the-page.js
//
//     node game/tests/test-10721-bars-on-the-page.js
//
// WHY THIS EXISTS. Issue #10721. On 28 Dec on Dev the needs bars were set to
// shown and were not on the screen. The server's script draws them only when
// what they say differs from what it drew last, and it kept that memory when
// the drawing was gone: the page loads a second after the first frames in the
// world, and since #8949 leaving the world takes the bars down. On Dev needs
// are paused, so nothing they say ever differs, and they never came back. The
// wounds box is drawn the same way.
//
// What it checks, with the real scripts out of gamemode.js, the real
// worldOffScreen, hudPageUp and cameBack out of thornswood-front.js and a
// stand-in page, in the order that morning's log has them:
//   1. frames before the page is up draw nothing, and once it is up the needs
//      bars (paused, as on Dev) and the wounds box are on it;
//   2. frames after that hand the page nothing more while nothing changes;
//   3. leaving for the character choice takes both down, and no frame puts
//      them back over the choice, whatever changes;
//   4. back in the world, on the same page and with the same numbers, both
//      are there again;
//   5. a page that reloads by itself gets both again;
//   6. the front says the page is up right after the overlays go in;
//   7. a front from before this, which says nothing about pages, still gets
//      both drawn.

'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const repo = path.join(__dirname, '..', '..');
let pass = 0, fail = 0;
function yes(what, ok) {
  if (ok) { pass++; console.log('PASS  ' + what); } else { fail++; console.log('FAIL  ' + what); }
}
const read = function (file) {
  return fs.readFileSync(path.join(repo, 'game', file), 'utf8').split('\r').join('');
};
const front = read('plugins/thornswood-front.js');
const gamemode = read('gamemode.js');

/* From `from` up to and with the first `to` after it. */
function between(src, from, to) {
  const a = src.indexOf(from);
  const b = a < 0 ? -1 : src.indexOf(to, a);
  return b < 0 ? '' : src.slice(a, b + to.length);
}
/* The owner script a block's hudScript() makes. */
function script(from, to) {
  const lifted = between(between(gamemode, from, to), '  function hudScript() {', '\n  }\n');
  return lifted ? new Function(lifted + '\nreturn hudScript();')() : '';
}
const NEEDS = script('// ==== thornswood needs: hunger, thirst and exhaustion ====', '// ==== end thornswood needs ====');
const HURT = script('// ==== thornswood injury and disease ====', '// ==== end thornswood injury and disease ====');
yes('the needs bars and the wounds box have their scripts in the gamemode', !!NEEDS && !!HURT);

const pageCode = between(front, '  let hudPages = 0;', '\n  }\n');
const offCode = between(front, '  function closeWindows(windows) {', '\n  }\n') +
  between(front, '  function worldOffScreen() {', '\n  }\n');
const backCode = between(front, '  function cameBack(now) {', '\n  }\n');
yes('the front says which page is up, takes the world down and knows when it is back',
    !!pageCode && !!offCode && !!backCode);

/* One game: the front's functions, the two scripts and the memory they share, over a page that can go away. */
function game(withFront) {
  const page = {
    els: {}, handed: 0,
    reload: function () { page.els = {}; },
    run: function (src) {
      const doc = {
        getElementById: function (id) { return page.els[id] || null; },
        createElement: function () {
          const el = { id: '', style: { cssText: '', display: '' }, innerHTML: '' };
          el.remove = function () { delete page.els[el.id]; };
          return el;
        },
        body: { appendChild: function (el) { page.els[el.id] = el; return el; } }
      };
      vm.runInNewContext(src, { document: doc, window: {}, console: console });
    }
  };
  const box = {
    console: console, page: page, connected: true, relogAt: 0, PROFILE: 1, WORLD_WINDOWS: {},
    T: { js: page.run, claimFocus: function () {}, placing: function () {} },
    sp: {
      storage: {}, destroyText: function () {},
      mpClientPlugin: { isConnected: function () { return box.connected; } },
      Game: { getPlayer: function () { return {}; } },
      browser: { executeJavaScript: function (src) { page.handed++; page.run(src); } }
    },
    nameTags: function () { return null; }, clearOverhead: function () {}, log: function () {},
    gameMenuOpen: function () { return false; }, choiceUp: function () { return false; },
    menuGone: function () {}, setMenuPhase: function () {}, placeSaid: '',
    state: {}, needs: null, hurt: null
  };
  vm.createContext(box);
  if (withFront) { vm.runInContext(pageCode + '\n' + offCode + '\n' + backCode, box); }
  box.needsScript = vm.runInContext('(function(ctx){' + NEEDS + '\n})', box);
  box.hurtScript = vm.runInContext('(function(ctx){' + HURT + '\n})', box);
  return {
    box: box, page: page,
    say: function (js) { return vm.runInContext(js, box); },
    // One frame: skymp5-client runs every owner script over one lasting state.
    frame: function () {
      box.needsScript({ value: box.needs, state: box.state, sp: box.sp });
      box.hurtScript({ value: box.hurt, state: box.state, sp: box.sp });
    },
    bars: function () { const e = page.els['ts-hud']; return !!e && /Hunger/.test(e.innerHTML) && /Paused/.test(e.innerHTML); },
    wounds: function () { const e = page.els['ts-hurt']; return !!e && /Broken arm/.test(e.innerHTML) && e.style.display !== 'none'; }
  };
}
const PAUSED = { at: 1, food: 100, drink: 100, rest: 100, temp: 50, survivalPaused: true };
const WOUND = { show: ['Broken arm'], limbs: { arm: true }, care: true };

if (NEEDS && HURT && pageCode && offCode && backCode) {
  const g = game(true);
  g.box.needs = PAUSED; g.box.hurt = WOUND;
  g.say('globalThis.__thornswoodInWorld = true;');
  g.frame(); g.frame();
  yes('1 before the page is up nothing is drawn', g.page.handed === 0);
  yes('1 and the wound is still known to the plugin', g.say('globalThis.thornswoodBrokenLimbs && globalThis.thornswoodHurtCare') === 1);
  g.page.reload();
  g.say('hudPageUp();');
  g.frame();
  yes('1 once it is up the paused needs bars are on it', g.bars());
  yes('1 and the wounds box', g.wounds());

  const after = g.page.handed;
  for (let i = 0; i < 100; i++) { g.frame(); }
  yes('2 a hundred frames with nothing changed hand the page nothing', g.page.handed === after);

  g.say('globalThis.__thornswoodInWorld = false; connected = false; worldOffScreen();');
  yes('3 leaving the world takes both down', !g.page.els['ts-hud'] && !g.page.els['ts-hurt']);
  g.frame();
  g.box.needs = Object.assign({}, PAUSED, { at: 2, food: 80 });
  g.box.hurt = { show: ['Deep cut'], limbs: {} };
  g.frame();
  yes('3 and nothing is drawn over the character choice', !g.page.els['ts-hud'] && !g.page.els['ts-hurt']);

  g.box.needs = PAUSED; g.box.hurt = WOUND;
  yes('4 not back before the connection is', g.say('relogAt = 5; cameBack(10);') === false);
  g.frame();
  yes('4 so still nothing over the choice', !g.page.els['ts-hud'] && !g.page.els['ts-hurt']);
  yes('4 the pick connects again and the world is back', g.say('connected = true; cameBack(20);') === true);
  g.frame();
  yes('4 the same paused bars are on the page again', g.bars());
  yes('4 and the same wound', g.wounds());

  g.page.reload();
  g.say('hudPageUp();');
  g.frame();
  yes('5 a page that reloaded by itself gets both again', g.bars() && g.wounds());

  yes('6 the front says the page is up right after the overlays go in',
      /OVERLAYS\.forEach\(inject\);\n\s+hudPageUp\(\);/.test(front));

  const old = game(false);
  old.box.needs = PAUSED; old.box.hurt = WOUND;
  old.frame();
  yes('7 a front that says nothing about pages still gets both', old.bars() && old.wounds());
}

console.log('');
console.log(pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
