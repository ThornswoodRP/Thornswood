'use strict';
/*
  test-4773-mic-indicator.js

      node game/tests/test-4773-mic-indicator.js

  Issue #4773. The microphone indicator worked out "live" on its own rules.
  While staff had you silenced, holding push to talk still pulsed it as if
  your voice was going out; with push to talk off it sat at resting while
  the microphone was open. A silenced person was never shown that their
  voice was not going out.

  This runs the real game page (game/ui/thornswood-voice.js) in a sandbox
  with a fake browser, and reads the indicator it draws from the launcher's
  state, the launcher being the only thing that holds a microphone (#7002).
  One line is added before the page's last close so the harness can hand it
  a silence; the file on disk is not touched.

  Read only. Never connects to anything.
*/
const fs = require('fs');
const path = require('path');
const vm = require('vm');

let pass = 0, fail = 0;
function yes(w, c) { if (c) { pass++; console.log('PASS  ' + w); } else { fail++; console.log('FAIL  ' + w); } }

const ROOT = path.join(__dirname, '..', '..');
const CR = String.fromCharCode(13);
const ME = 7;

function page() {
  let src = fs.readFileSync(path.join(ROOT, 'game', 'ui', 'thornswood-voice.js'), 'utf8').split(CR).join('');
  const end = src.lastIndexOf('})();');
  const hook = '  window.__t = { cfg: cfg, hush: function (on) { noteHush(cfg.profileId, on); drawMic(); } };\n';
  src = src.slice(0, end) + hook + src.slice(end);
  const made = [];
  const el = function () {
    const e = { style: {}, className: '', innerHTML: '', appendChild: function () { }, setAttribute: function () { } };
    made.push(e);
    return e;
  };
  const doc = {
    getElementById: function () { return null; },
    createElement: el,
    body: { appendChild: function () { } }, head: { appendChild: function () { } },
    querySelector: function () { return null; }
  };
  const win = { skyrimPlatform: { sendMessage: function () { } } };
  const sandbox = {
    window: win, document: doc, navigator: {}, location: { href: 'file:///x' },
    setInterval: function () { return 0; }, clearInterval: function () { },
    setTimeout: function () { return 0; }, clearTimeout: function () { },
    console: { log: function () { } },
    fetch: function () { return Promise.reject(new Error('no')); },
    Promise: Promise, Map: Map, Math: Math, Number: Number, String: String, JSON: JSON,
    Date: Date, Object: Object, Array: Array, isFinite: isFinite
  };
  vm.createContext(sandbox);
  vm.runInContext(src, sandbox);
  const t = win.__t;
  t.cfg.profileId = ME;
  // The indicator is the element the page gave its id.
  return {
    V: win.thornswoodVoice, t: t,
    mic: function () {
      const b = made.filter(function (e) { return e.id === 'thornswood-mic'; })[0];
      return b ? { live: b.className === 'tw-live', word: (/<span[^>]*>([^<]*)<\/span>/.exec(b.innerHTML) || [])[1] || '' } : null;
    }
  };
}

// ------------------------------------------------ the launcher's microphone
{
  const g = page();
  // The launcher's state as the plugin pushes it: mic ready, 2 peers, not sending.
  g.V.setLauncherStatus(true, 2, false, 'local', false);
  let m = g.mic();
  yes('key up: resting', !!m && !m.live && m.word !== 'SILENCED');

  g.V.setTalking(true);
  m = g.mic();
  yes('key down: live before the launcher answers', m.live);

  g.t.hush(true);
  g.V.setLauncherStatus(true, 2, false, 'local', false);   // the launcher leaves a silence out
  m = g.mic();
  yes('silenced with the key down: not live, and SILENCED', !m.live && m.word === 'SILENCED');

  g.t.hush(false);
  g.V.setLauncherStatus(true, 2, true, 'local', false);
  m = g.mic();
  yes('the silence lifted: live, and the word is the mode again', m.live && m.word !== 'SILENCED');

  // The voice lock with the key let go: the launcher says it is sending.
  g.V.setTalking(false);
  g.V.setLauncherStatus(true, 2, true, 'local', false);
  m = g.mic();
  yes('sending with no key held (the lock): live', m.live);
}

// ------------------------------------------------ one test, and no microphone here
{
  const src = fs.readFileSync(path.join(ROOT, 'game', 'ui', 'thornswood-voice.js'), 'utf8');
  const a = src.indexOf('  function drawMic() {');
  const b = src.indexOf('\n  }', a);
  const draw = src.slice(a, b);
  yes('the indicator reads voiceOut()',
      /voiceOut\(\)/.test(draw) && !/talking/.test(draw.replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '')));
  // The first word from the launcher is what says there is any voice at all.
  const g = page();
  yes('before the launcher says anything, the indicator says NO VOICE', g.mic().word === 'NO VOICE' && !g.mic().live);
  g.V.setTalking(true);
  yes('and the key down does not light it', !g.mic().live);
  g.V.setLauncherStatus(false, 0, false, 'local', false);
  yes('a launcher with no microphone is LISTENING ONLY', g.mic().word === 'LISTENING ONLY' && !g.mic().live);
}

console.log('');
console.log(pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
