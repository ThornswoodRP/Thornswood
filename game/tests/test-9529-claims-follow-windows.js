// test-9529-claims-follow-windows.js
//
//     node game/tests/test-9529-claims-follow-windows.js
//
// WHY THIS EXISTS. Issue #9529: the Esc menu shut itself while somebody was
// reading it. A Main session on 18 December logged "the menu claim has held
// the keyboard for two minutes, closing it and taking it back" two minutes
// to the millisecond after menu:opened. Every claim but the chat box's had a
// two-minute cap in thornswood-front.js that closed its window and took the
// keyboard back (#4812 put every window on it).
//
// The cap was there for claims that went up and never came down, so the
// keyboard stayed with a page that had nothing on it. Those are closed where
// they happen now, and the cap is gone:
//   1. no claim has a clock: no claimedAt, no CAP_CLOSES, no cap line;
//   2. every claim but the chat box's and the character choice's goes up on
//      its page's own word that its window is drawn (<name>:opened, the
//      wheel's __shown, the away window's afk:shown), so the window's Escape
//      and Close are always there to bring it down;
//   3. a page that reloads takes every window with it, and every claim goes
//      with them: the reload branch, run in a sandbox, releases each one;
//   4. the furniture panel (#4812) closes the way every panel does: its page's
//      close says furniture:closed and the plugin releases the claim.
//
// Read only.

'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const repo = path.join(__dirname, '..', '..');
let pass = 0, fail = 0;
function yes(what, ok) {
  if (ok) { pass++; console.log('PASS  ' + what); } else { fail++; console.log('FAIL  ' + what); }
}

const CR = String.fromCharCode(13);
const pluginDir = path.join(repo, 'game', 'plugins');
function read(p) { return fs.readFileSync(p, 'utf8').split(CR).join(''); }
const front = read(process.env.FRONT || path.join(pluginDir, 'thornswood-front.js'));

// ---- 1. no clock on a claim -------------------------------------------------------------
yes('no claim keeps the time it went up (claimedAt)', front.indexOf('claimedAt') < 0);
yes('no list of windows for a cap to close (CAP_CLOSES)', front.indexOf('CAP_CLOSES') < 0);
yes('nothing closes a panel for holding the keyboard two minutes',
    front.indexOf('held the keyboard for two minutes, closing it') < 0);

// ---- 2. every claim goes up on its page's word ------------------------------------------
const OWN = { chat: true, select: true };   // the chat box's own handshake, and choiceUp()
const raises = [];
fs.readdirSync(pluginDir).filter(function (f) { return f.endsWith('.js'); }).forEach(function (f) {
  read(path.join(pluginDir, f)).split('\n').forEach(function (line, i) {
    const m = /claimFocus\(\s*'([a-z]+)'\s*,(?!\s*false\s*\))/.exec(line);
    if (m && !/^\s*(\/\/|\*)/.test(line)) { raises.push({ who: m[1], line: line, at: f + ':' + (i + 1) }); }
  });
});
yes('the plugins claim the keyboard by name, the Esc menu, the wheel and the away window among them',
    raises.length >= 10 && ['menu', 'wheel', 'afk', 'furniture'].every(function (n) {
      return raises.some(function (r) { return r.who === n; });
    }));
const early = raises.filter(function (r) {
  if (OWN[r.who]) { return false; }
  return !(new RegExp("'" + r.who + ":(map )?opened'").test(r.line) ||
           (r.who === 'wheel' && /'__shown'/.test(r.line)) ||
           (r.who === 'afk' && /^\s*if \(afkAskAt\) \{ T\.claimFocus\('afk', true\); \}$/.test(r.line)));
});
yes('every other claim goes up only on its page saying it is drawn' +
    (early.length ? ' (not: ' + early.map(function (r) { return r.who + ' at ' + r.at; }).join(', ') + ')' : ''),
    early.length === 0);

const emotesPage = read(path.join(repo, 'game', 'ui', 'thornswood-emotes.js'));
const afkPage = read(path.join(repo, 'game', 'ui', 'thornswood-afk.js'));
yes('the wheel page says __shown once thornswoodSetWheel has drawn it',
    /window\.thornswoodSetWheel = function[\s\S]*?drawRows\(\);\n\s*say\('__shown'\);\n\s*\};/.test(emotesPage));
yes('the away window says shown once it is drawn', /elHere\.focus\(\);[\s\S]*?tell\('shown'\);/.test(afkPage));
yes('afk:shown is what calls afkShown, the one place the away window claims',
    /if \(what === 'afk:shown'\) \{ afkShown\(\); return; \}/.test(front) &&
    /function afkShown\(\) \{\n\s*if \(afkAskAt\) \{ T\.claimFocus\('afk', true\); \}\n\s*\}/.test(front));
const ask = /function afkAsk\(now\) \{[\s\S]*?\n {2}\}/.exec(front);
yes('asking "Are you still here?" claims nothing by itself',
    !!ask && ask[0].indexOf('claimFocus') < 0);

// ---- 3. a reload takes every claim with its windows -------------------------------------
const reloadAt = front.indexOf("    if (what === 'bridge is up') {\n      if (phase >= 2) {");
const reload = reloadAt < 0 ? '' : front.slice(reloadAt, front.indexOf('\n      return;\n    }', reloadAt));
const loop = /\n(\s*for \(const who of Object\.keys\(claims\)\) \{[\s\S]*?\n\s*\})\n/.exec(reload);
yes('the reload branch walks every claim', !!loop);
if (loop) {
  const released = [];
  const claims = { menu: true, wheel: true, chat: true, skills: false };
  vm.runInNewContext(loop[1], {
    claims: claims, Object: Object,
    T: { claimFocus: function (who, on) { released.push(who + ' ' + on); claims[who] = !!on; } }
  });
  yes('a reload with the Esc menu, the wheel and the chat box up releases all three and nothing else',
      released.sort().join(',') === 'chat false,menu false,wheel false');
}

// ---- 4. the furniture panel closes like every panel -------------------------------------
const furniture = read(path.join(repo, 'game', 'ui', 'thornswood-furniture.js'));
yes('the furniture page assigns window.thornswoodFurniture with a close',
    /window\.thornswoodFurniture = \{[\s\S]*?close: close,/.test(furniture) && /function close\(\) \{/.test(furniture));
yes('  and its close says furniture:closed', /function close\(\) \{[\s\S]*?tell\('closed'\);/.test(furniture));
yes('  which the plugin answers by releasing the claim',
    front.includes("if (what === 'furniture:closed') { stopDesigner(); T.claimFocus('furniture', false); return; }"));

console.log('');
console.log(pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
