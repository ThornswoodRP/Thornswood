'use strict';
/*
  The page the game draws every panel in, for a browser harness.

  A panel is never alone in the game. The engine's page puts a sheet of its own
  under it (skymp5-front/src/main.scss in the engine's repository) and every
  other overlay is loaded beside it, in the order thornswood-front.js's OVERLAYS
  has. A harness with a sheet somebody wrote out from memory, or with one panel
  on an empty page, passed while the same page came out small and squashed in the
  game (#10373). So the sheet is written down once, here, and agrees() holds it
  against the engine's own where the engine is checked out.
*/
const fs = require('fs');
const path = require('path');
const url = require('url');
const ROOT = path.join(__dirname, '..', '..');
const UI = path.join(ROOT, 'game', 'ui');
const ENGINE = path.join(ROOT, 'engine', 'skymp', 'skymp5-front', 'src', 'main.scss');

const css = '* { margin: 0; padding: 0; box-sizing: border-box; user-select: none; border: none; background: none; } body { overflow: hidden; }';

function flat(text) { return text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\s+/g, ''); }

const front = fs.readFileSync(path.join(ROOT, 'game', 'plugins', 'thornswood-front.js'), 'utf8');
const overlays = new Function('return ' + /const OVERLAYS = (\[[\s\S]*?\]);/.exec(front)[1])();
/* What index.html loads before any overlay, but for the two files the launcher writes on each machine. */
const first = Array.from(fs.readFileSync(path.join(UI, 'index.html'), 'utf8').matchAll(/<script src="(thornswood-[a-z]+\.js)">/g), function (m) { return m[1]; })
  .filter(function (f) { return f !== 'thornswood-characters.js' && f !== 'thornswood-hints.js'; });

module.exports = {
  css: css,
  /* Every script of the page, in the order the game runs them. */
  files: first.concat(overlays.filter(function (f) { return first.indexOf(f) < 0; })),
  addresses: function () { return module.exports.files.map(function (f) { return url.pathToFileURL(path.join(UI, f)).href; }); },
  /* null when the engine is not checked out here, or whether css is still what its page has. */
  agrees: function () {
    return fs.existsSync(ENGINE) ? flat(fs.readFileSync(ENGINE, 'utf8')).indexOf(flat(css)) === 0 : null;
  }
};
