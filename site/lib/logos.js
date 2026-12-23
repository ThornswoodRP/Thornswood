'use strict';
/*
  A GROUP'S LOGO PICTURE, between the game and the bot (#9838). Patrick, 21
  Dec 2026: the picture is sent to the bot in Discord, and staff press Approve
  or Refuse there.

  data/logos.json is a list of { id, server, key, name, account, state, at,
  picture }, one row to a group and server:
    asked   somebody whose role may change the group's look pressed Send a
            picture in the game, and their account may send one with /logo;
    sent    the bot has it in front of staff;
    yes     approved, with the picture the bot made of it; or
    no      refused. Either waits here for the game, which finds it in the
            door's list, takes it, saves it and says done.
  The game says done, too, of a press it no longer waits for.

  Both callers hold the bot's key (serve.js checks it). A row goes after
  LOGO_DAYS, with the gallery queue's (retention.js).
*/

// Its functions, given before it loads any other module, so a module that
// needs this one back finds them.
module.exports = { logosForDoor, logoFromBot, logoFromGame, sweepLogos };

const crypto = require('crypto');
const path = require('path');
const { DATA } = require('./base');
const { jsonFile, putJson } = require('./store');
const { LINKED } = require('./discord');
const { accountOfProfile } = require('./members');

const LOGOS = path.join(DATA, 'logos.json');
const KEY = /^[a-z]{1,20}:[A-Za-z0-9_-]{1,100}$/;
const PICTURE = /^data:image\/webp;base64,[A-Za-z0-9+/]{16,40000}={0,2}$/;
const NOT_SAVED = { ok: false, said: 'The site could not save that. Try again.' };

const rows = () => jsonFile(LOGOS, []);
const LOGO_DAYS = 90;
const save = (list, answer) => putJson(LOGOS, list) ? answer : NOT_SAVED;

/* What the game asks: { do: ask | take | done, key, name, who, id }. */
function logoFromGame(o, server) {
  const what = String((o && o.do) || ''), key = String((o && o.key) || ''), list = rows();
  if (what === 'ask') {
    if (!KEY.test(key)) return { ok: false, said: 'That is no group.' };
    const account = accountOfProfile(jsonFile(LINKED, {}), o.who);
    if (!account) return { ok: false, said: 'Your character is not linked to a Discord account, so you have nobody to send it as.' };
    const id = crypto.randomBytes(8).toString('hex'), rest = list.filter((r) => r.server !== server || r.key !== key);
    rest.push({ id, server, key, name: String(o.name || '').slice(0, 60), account, state: 'asked', at: Date.now(), picture: '' });
    return save(rest, { ok: true, id, said: 'Send the picture in the Thornswood Discord with /logo.' });
  }
  const row = list.find((r) => r.server === server && r.id === String(o && o.id));
  if (what === 'take') return row && row.state === 'yes' ? { ok: true, picture: row.picture } : { ok: false, said: 'That is no picture waiting.' };
  if (what === 'done') return row ? save(list.filter((r) => r !== row), { ok: true }) : { ok: true };
  return { ok: false, said: 'That is no question.' };
}

/* What the bot asks: { do, account, id, picture }. */
function logoFromBot(o) {
  const what = String((o && o.do) || ''), list = rows();
  if (what === 'mine') {
    // The newest press, when they pressed it in two groups.
    const row = list.filter((r) => r.state === 'asked' && r.account === String(o.account || '')).pop();
    return row ? { ok: true, id: row.id, name: row.name, server: row.server } : { ok: false };
  }
  const row = list.find((r) => r.id === String((o && o.id) || ''));
  if (what === 'sent' && row && row.state === 'asked') { row.state = 'sent'; return save(list, { ok: true }); }
  if ((what === 'yes' || what === 'no') && row && row.state === 'sent') {
    const picture = what === 'yes' ? String(o.picture || '') : '';
    if (what === 'yes' && !PICTURE.test(picture)) return { ok: false, said: 'That is not the picture the bot makes.' };
    Object.assign(row, { state: what, picture });
    return save(list, { ok: true });
  }
  return { ok: false, said: 'Nobody is waiting for that picture any more.' };
}

/* For the door's list: what became of the pictures this server's groups sent. */
function logosForDoor(server) {
  return rows().filter((r) => r.server === server && r.state !== 'asked').map((r) => ({ id: r.id, key: r.key, state: r.state }));
}

function sweepLogos(now) {
  const list = rows(), kept = list.filter((r) => r.at > now - LOGO_DAYS * 86400000);
  if (kept.length === list.length) return { rows: list.length, kept: kept.length, written: false };
  const written = putJson(LOGOS, kept);
  if (!written) console.log('[thornswood-docs] could not drop the rows of logos.json past their ' + LOGO_DAYS + ' days');
  return { rows: list.length, kept: kept.length, written };
}

Object.assign(module.exports, { LOGOS });
