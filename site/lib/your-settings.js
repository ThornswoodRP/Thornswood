/*
  Each Discord account's settings, kept here and nowhere else (#5939).

  Patrick, 12 Nov: "chacrthers, saves, and settings should all be cloud saved
  by the server and linked to your discord and not all be saved locally".
  Until then every setting a person chose lived only on their PC: the keys,
  field of view, chat fade and needs bars the in-game Settings panel writes
  into Data\SKSE\Plugins\Thornswood.ini, the emote wheel's slots, whether the
  scroll is shown before the character choice, SkyUI's favourite groups, and
  the launcher's own choices in config.json. An uninstall, a new game folder or
  another PC started them all over.

  A mod's own settings are not kept (#9210). Patrick, 16 Dec: the server sets
  every mod's settings, and nobody changes them (#9209). So MCM Helper's
  Data\MCM\Settings files and QuickLoot's DefaultConfig.json are not names
  here, and what an account kept under them before is dropped at its next send.

  So the site keeps them as files under the Discord id, in settings.json:

    { "<discord id>": { at, files: { "<name>": "<text>" } } }

  The launcher puts them in place before the game starts and sends them back
  when it closes (YourSettings.cs), and sends launcher.json whenever one of
  its own choices changes. What belongs to the PC (the microphone's name,
  the voice address, screen and graphics settings) is never among them.

  Only the names below, only text, each of them capped, so an account
  can keep its settings and nothing else here. Pure apart from the path:
  the route reads the file, calls merge, and writes it.
*/

'use strict';

const path = require('path');
const { DATA } = require('./base');

const SETTINGS = path.join(DATA, 'settings.json');
// The names an account may keep.
const NAMES = [
  /^launcher\.json$/,
  /^game\/Thornswood\.ini$/,
  /^game\/thornswood-emote-slots\.json$/,
  /^game\/thornswood-intro\.txt$/,
  // SkyUI's favourite groups, each character's (#4511).
  /^game\/favourite-groups\.json$/
];
// Thornswood.ini is 8,523 bytes on One (12 Nov), with room to grow. With
// five names, that caps an account at 320 KB.
const FILE_MOST = 64 * 1024;

function nameOk(n) { return typeof n === 'string' && !n.includes('..') && NAMES.some((re) => re.test(n)); }

/*
  The account's files with what was sent laid over them: a text replaces the
  file of that name, null removes it. A file kept under a name the site no
  longer keeps (a mod menu's, before #9210) is not handed back. Returns
  { files } or { why } when the whole of it is refused, and then nothing
  changes.
*/
function merge(have, sent) {
  if (!sent || typeof sent !== 'object' || Array.isArray(sent)) return { why: 'no files were sent' };
  // A Map, so no name sent can reach a property every object has; the
  // object handed back is made from it with Object.fromEntries, which only
  // ever makes own properties.
  const files = new Map(Object.entries((have && have.files && typeof have.files === 'object') ? have.files : {})
    .filter(([n]) => nameOk(n)));
  for (const n of Object.keys(sent)) {
    if (!nameOk(n)) return { why: n.slice(0, 100) + ' is not a setting the site keeps' };
    const v = sent[n];
    if (v === null) { files.delete(n); continue; }
    if (typeof v !== 'string') return { why: n + ' is not text' };
    if (Buffer.byteLength(v, 'utf8') > FILE_MOST) return { why: n + ' is larger than ' + (FILE_MOST / 1024) + ' KB' };
    files.set(n, v);
  }
  return { files: Object.fromEntries(files) };
}

module.exports = { merge, nameOk, SETTINGS };
