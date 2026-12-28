// test-4846-banner-plain-text.js
//
//     node game/tests/test-4846-banner-plain-text.js
//
// #4846. The banner shown before a restart (and every other alertAll line)
// put its text into the page as HTML: the script quoted it with
// JSON.stringify, which makes it safe as a string, and then added it to
// innerHTML, which reads "<" and "&" as markup. A restart reason such as
// "fix <armor> list" lost words, and markup in one was drawn on every screen.
//
//   B  the banner's text is the text as typed: "<", ">" and "&" are not read
//      as markup, and a would-be tag adds no element
//   L  the banner keeps its place and look: one box in #ts-alert, styled, and
//      shown, then hidden after its time
//   Q  quotes and a backslash in the text survive both levels of quoting
//
// Runs alertScript out of the built game/gamemode.js: the script the game
// runs, and then the page code it hands the browser, in a small DOM stand-in.
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..');
const src = fs.readFileSync(process.env.GM || path.join(ROOT, 'game', 'gamemode.js'), 'utf8').split('\r').join('');
let pass = 0, fail = 0;
function yes(what, cond) {
  if (cond) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what); }
}

const a = src.indexOf('function alertScript() {');
const b = a < 0 ? -1 : src.indexOf('\n}\n', a);
yes('the gamemode has alertScript', a >= 0 && b > a);
const alertScript = new Function(src.slice(a, b + 2) + '\nreturn alertScript;')();

// The page: just enough DOM for the banner, and a record of what it was given.
function page() {
  const made = [];
  function element(tag) {
    const el = { tag: tag, id: '', style: {}, children: [], parent: null, html: null, text: '' };
    Object.defineProperty(el, 'innerHTML', {
      get: function () { return el.html; },
      set: function (v) { el.html = String(v); el.children = []; }
    });
    Object.defineProperty(el, 'textContent', {
      get: function () { return el.text + el.children.map(function (c) { return c.textContent; }).join(''); },
      set: function (v) { el.text = String(v); el.children = []; el.html = null; }
    });
    el.appendChild = function (c) { c.parent = el; el.children.push(c); return c; };
    made.push(el);
    return el;
  }
  const body = element('body');
  const timers = [];
  const doc = {
    body: body,
    createElement: element,
    getElementById: function (id) { return made.filter(function (e) { return e.id === id && e.parent; })[0] || null; }
  };
  const win = { __tsAlertT: 0 };
  return {
    body: body, made: made, timers: timers,
    run: function (code) {
      new Function('document', 'window', 'setTimeout', 'clearTimeout', code)(
        doc, win, function (fn, ms) { timers.push({ fn: fn, ms: ms }); return timers.length; }, function () {});
    }
  };
}

function show(text, tone, ms) {
  const sent = [], notes = [];
  const ctx = {
    value: { text: text, at: Date.now() + Math.random(), tone: tone, ms: ms },
    state: {},
    sp: {
      Debug: { notification: function (t) { notes.push(t); } },
      browser: { executeJavaScript: function (code) { sent.push(code); } }
    }
  };
  new Function('ctx', alertScript())(ctx);
  const p = page();
  let threw = '';
  try { if (sent[0]) { p.run(sent[0]); } } catch (e) { threw = String(e); }
  const host = p.made.filter(function (e) { return e.id === 'ts-alert'; })[0] || null;
  return { sent: sent, notes: notes, p: p, host: host, threw: threw };
}

// ------------------------------------------------------------- B: text ---
{
  const text = 'The server restarts in 60 seconds: fix <armor> list & <b>gear</b>.';
  const r = show(text, 'bad', 9000);
  yes('B the page code runs' + (r.threw ? ' (threw ' + r.threw + ')' : ''), r.sent.length === 1 && !r.threw && !!r.host);
  yes('B the banner reads exactly as typed, "<", ">" and "&" included (' + (r.host ? JSON.stringify(r.host.textContent) : 'no banner') + ')',
      !!r.host && r.host.textContent === text);
  yes('B and no markup is read from it: nothing in the banner was set through innerHTML',
      !!r.host && r.p.made.every(function (e) { return e.html === null || e.html === ''; }));
  yes('B the corner message is the text as typed too', r.notes[0] === text);
}

// ------------------------------------------------------- L: the look ---
{
  const r = show('A restart comes in 30 seconds.', 'bad', 7000);
  const box = r.host && r.host.children[0];
  yes('L one box in #ts-alert, on the page', !!r.host && r.host.parent === r.p.body && r.host.children.length === 1);
  yes('L the box keeps its style, with the warning colour for a restart',
      !!box && /display:inline-block/.test(box.style.cssText || '') && /#e0645a/.test(box.style.cssText || '') &&
      /font-size:calc\(28 \* var\(--hud,1px\)\)/.test(box.style.cssText || ''));
  yes('L the banner is shown and hidden after its time',
      !!r.host && r.host.style.display === '' && r.p.timers.length === 1 && r.p.timers[0].ms === 7000 &&
      (r.p.timers[0].fn(), r.host.style.display === 'none'));
  const calm = show('Welcome.', '', 0);
  const calmBox = calm.host && calm.host.children[0];
  yes('L a line with no clock on it keeps the calm colour', !!calmBox && /#d9ab52/.test(calmBox.style.cssText || ''));
}

// ------------------------------------------------------- Q: quoting ---
{
  const text = 'Jarl\'s "orders": C:\\Thornswood \\ </div><script>x</script>';
  const r = show(text, 'bad', 9000);
  yes('Q quotes, a backslash and a closing tag come through whole (' + (r.host ? JSON.stringify(r.host.textContent) : 'no banner') + ')',
      !r.threw && !!r.host && r.host.textContent === text && r.host.children.length === 1);
}

console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
