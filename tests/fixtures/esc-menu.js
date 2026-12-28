'use strict';
/*
  The Esc menu as the game loads it: thornswood-theme.js, thornswood-icons.js, thornswood-menu-kit.js, a file for each
  page, and thornswood-menu.js last, in the order thornswood-front.js's
  OVERLAYS has them. A harness that wants the menu asks here, so a page added
  to that list is in every harness with it.
*/
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..', '..');
const UI = path.join(ROOT, 'game', 'ui');
const front = fs.readFileSync(path.join(ROOT, 'game', 'plugins', 'thornswood-front.js'), 'utf8');
const list = /const OVERLAYS = (\[[\s\S]*?\]);/.exec(front);
const files = new Function('return ' + list[1])().filter(function (f) { return /^thornswood-(theme|icons|menu)[-.]/.test(f); });

function text(f) { return fs.readFileSync(path.join(UI, f), 'utf8').split('\r').join(''); }

module.exports = {
  files: files,
  paths: files.map(function (f) { return path.join(UI, f); }),
  /* Every file's text in one, in order, with no carriage returns. */
  source: function () {
    return files.map(text).join('\n');
  },
  /* A panel that draws with the menu's look (Help, Settings, the character choice), the look first, as the game loads them. */
  themed: function (f) { return text('thornswood-theme.js') + '\n' + text('thornswood-icons.js') + '\n' + text(f); }
};
