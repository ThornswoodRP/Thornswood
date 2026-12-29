/*
  The live page for staff (#9079): who is in the world on each server right
  now, the asks staff make of a game server from the page, and who is
  speaking on its voice service.
*/

'use strict';

// Its functions, given before it loads any other module, so a module that
// needs this one back finds them (a function is there from the top of its
// file).
module.exports = { askBoard, askLive, boardAsk, cleanLiveAsk, liveAsksFor, liveNow, liveTurn, voiceSpeakers };

const crypto = require('crypto');
const http   = require('http');

/*
  WHY. Patrick, 13 Dec 2026, page answer A on upstream SkyMP's admin panel
  (their pull request 2814): take its live views into our staff area,
  behind the staff sign in we already use. The hub kept the record of what
  happened (bans, notes, PKs, sessions, the gold log); nothing on it said
  what is happening now, or let staff act on it without being in the game.

  WHAT IS KEPT AND WHERE. In memory only, nothing on disk. Who is in the
  world is each game server's own report, a few seconds old at most while
  somebody watches. An ask lives here until its game server answers it, and
  is shown for ASK_SHOWN_MS after. What an ask did is recorded by the game
  server that did it, in its moderation.log, the same line its in-game
  word writes, which the bot says in the staff channel. So a restart of the
  site loses only asks no game server had answered yet, which the page then
  no longer shows; nothing done is lost from the record.

  THE TURN. Each game server asks POST /api/live (the door key in the
  X-Thornswood-Key header, /dev/api/live for the dev server) with who is in
  the world and its answers to the asks it had. It gets the asks still
  waiting for it, and next, when to ask again: WATCHED_MS while a staff
  member has its live page open (asked in the last WATCHED_FOR_MS), and
  IDLE_MS while nobody does.

  ONCE, AND NOT LATE. A game server keeps the ids of the asks it did and
  answers one it is handed again from what it did, so an ask is handed
  until it is answered. An ask nobody answered within ASK_LATE_MS is closed
  as not answered: a kick asked while a server was down must not land on
  somebody an hour later, and the page says to read the staff channel for
  whether it was done before the answer was lost.
*/
const WATCHED_MS = 2000;
const IDLE_MS = 10000;
const WATCHED_FOR_MS = 30000;
const ASK_LATE_MS = 60000;
const ASK_SHOWN_MS = 30 * 60000;
const ASKS_KEPT = 100;
// A report older than this says the game server is not telling the site.
const STALE_MS = 30000;
/*
  GIVE, HEAL, TELEPORT, FREEZE AND UNFREEZE. Patrick, 16 Dec 2026: "I need
  to be able to give, heal, and telport players to palces and probably more
  from this panel aswell". Each is the in-game word's own doer on the game
  server (/give at a person, /heal for, /tp at a person, /freeze,
  /unfreeze), which checks the rank again there. Held to its shape here: an
  item is a name or a form id of at most ITEM_MOST characters and a count of
  1 to GIVE_MOST, the most /give hands over; a place is at most PLACE_MOST
  characters, or another person by profile.
*/
const ACTS = ['kick', 'warn', 'silence', 'unsilence', 'message', 'announce', 'look',
              'give', 'heal', 'teleport', 'freeze', 'unfreeze'];
// heal for somebody else is the admins' in the game (staff-heal.ts), so here too.
const ADMIN_ACTS = ['heal'];
const SILENCE_MOST_MIN = 24 * 60;
const GIVE_MOST = 100000;
const ITEM_MOST = 100;
const PLACE_MOST = 120;

const servers = {
  main: { at: 0, people: [], watched: 0, asks: [] },
  dev:  { at: 0, people: [], watched: 0, asks: [] }
};

function line(v, most) {
  return String(v == null ? '' : v).replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, most);
}
function wholeOrNull(v) {
  return (typeof v === 'number' && Number.isFinite(v)) ? Math.round(v) : null;
}

/* One person as a game server reported them, held to its shape. */
function cleanPerson(p) {
  if (!p || typeof p !== 'object') return null;
  const pid = Number(p.pid);
  if (!Number.isSafeInteger(pid) || pid <= 0) return null;
  return {
    pid,
    name: line(p.name, 80),
    actor: /^[0-9a-f]{1,8}$/i.test(String(p.actor || '')) ? String(p.actor).toLowerCase() : '',
    account: /^\d{5,25}$/.test(String(p.account || '')) ? String(p.account) : '',
    place: line(p.place, 120),
    cell: line(p.cell, 120),
    health: wholeOrNull(p.health),
    silenced: Math.max(0, Math.min(SILENCE_MOST_MIN, Number(p.silenced) || 0)),
    frozen: p.frozen === true
  };
}

/* A look's answer (a pack and a profile), held to its shape. */
function cleanLook(l) {
  if (!l || typeof l !== 'object') return null;
  const pack = (Array.isArray(l.pack) ? l.pack : []).slice(0, 400).filter((e) => e && typeof e === 'object').map((e) => ({
    name: line(e.name, 80), record: line(e.record, 100),
    count: Math.max(0, Math.min(1e9, Number(e.count) || 0)), worn: e.worn === true
  }));
  const num = (v) => (typeof v === 'number' && Number.isFinite(v)) ? Math.round(v) : null;
  return {
    pid: Number(l.pid) || 0, name: line(l.name, 80), actor: line(l.actor, 8), place: line(l.place, 120), cell: line(l.cell, 120),
    pos: (Array.isArray(l.pos) ? l.pos : []).slice(0, 3).map((n) => Math.round(Number(n) || 0)),
    health: num(l.health), magicka: num(l.magicka), stamina: num(l.stamina),
    food: num(l.food), drink: num(l.drink), rest: num(l.rest), temp: num(l.temp),
    cls: line(l.cls, 60), prof: line(l.prof, 60),
    gold: Math.max(0, Number(l.gold) || 0), pack, more: l.more === true
  };
}

/* Asks past their time: unanswered ones closed as late, answered ones dropped from view. */
function age(s, now) {
  for (const a of s.asks) {
    if ((a.state === 'waiting') && now - a.at > ASK_LATE_MS) {
      a.state = 'late';
      a.said = 'The game server did not answer within a minute, so nothing more will be tried. ' +
               'If it was handed over, the staff channel says whether it was done.';
      a.doneAt = now;
    }
  }
  s.asks = s.asks.filter((a) => a.state === 'waiting' || now - (a.doneAt || a.at) <= ASK_SHOWN_MS).slice(-ASKS_KEPT);
}

/*
  A game server's turn: { people, done: [{ id, ok, said, look? }] }.
  Answers what it is handed back: { waiting, next }.
*/
function liveTurn(server, o, now) {
  const s = servers[server];
  const people = (Array.isArray(o && o.people) ? o.people : []).slice(0, 200).map(cleanPerson).filter(Boolean);
  s.people = people;
  s.at = now;
  const byId = {};
  s.asks.forEach((a) => { byId[a.id] = a; });
  for (const d of (Array.isArray(o && o.done) ? o.done : []).slice(0, 200)) {
    if (!d || typeof d !== 'object') continue;
    const a = byId[String(d.id || '')];
    if (!a || a.state !== 'waiting') continue;
    a.state = d.ok === true ? 'done' : 'failed';
    a.said = line(d.said, 300);
    if (a.act === 'look' && d.ok === true) a.look = cleanLook(d.look);
    a.doneAt = now;
  }
  age(s, now);
  const waiting = s.asks.filter((a) => a.state === 'waiting').map((a) => ({
    id: a.id, act: a.act, pid: a.pid, name: a.name, why: a.why, minutes: a.minutes, text: a.text,
    item: a.item, count: a.count, place: a.place, toPid: a.toPid, toName: a.toName,
    byName: a.byName, byId: a.by, byRank: a.byRank, board: a.board
  }));
  return { waiting, next: now - s.watched <= WATCHED_FOR_MS ? WATCHED_MS : IDLE_MS };
}

/*
  A staff member's ask, held to its shape, or { error } in words for the
  page. o: { server, act, pid, name, why, minutes, text, item, count,
  place, toPid }.
*/
function cleanLiveAsk(o) {
  if (!o || typeof o !== 'object') return { error: 'nothing was asked' };
  const server = o.server === 'dev' ? 'dev' : (o.server === 'main' ? 'main' : '');
  if (!server) return { error: 'say which server: main or dev' };
  const act = String(o.act || '');
  if (ACTS.indexOf(act) < 0) return { error: 'the page asked for something the site does not know' };
  const ask = { server, act, pid: 0, name: line(o.name, 80), why: line(o.why, 300), minutes: 0, text: line(o.text, 500),
                item: '', count: 0, place: '', toPid: 0, toName: '' };
  if (act !== 'announce') {
    const pid = Number(o.pid);
    if (!Number.isSafeInteger(pid) || pid <= 0) return { error: 'a profile number names the person' };
    ask.pid = pid;
  }
  if (act === 'warn' && !ask.why) return { error: 'a warning says what they did' };
  if ((act === 'message' || act === 'announce') && !ask.text) return { error: 'say what to send' };
  if (act === 'silence') {
    const m = Number(o.minutes);
    if (!Number.isInteger(m) || m < 1 || m > SILENCE_MOST_MIN) return { error: 'a silence is 1 to ' + SILENCE_MOST_MIN + ' minutes' };
    ask.minutes = m;
  }
  if (act === 'give') {
    const item = line(o.item, ITEM_MOST + 1);
    if (!item) return { error: 'say what to give: an item\'s name or its form id' };
    if (item.length > ITEM_MOST) return { error: 'an item is named in at most ' + ITEM_MOST + ' characters' };
    const n = Number(o.count);
    if (!Number.isInteger(n) || n < 1 || n > GIVE_MOST) return { error: 'a give is 1 to ' + GIVE_MOST };
    ask.item = item;
    ask.count = n;
  }
  if (act === 'teleport') {
    const place = line(o.place, PLACE_MOST + 1);
    const hasTo = o.toPid !== undefined && o.toPid !== null && o.toPid !== '' && o.toPid !== 0;
    if (place && hasTo) return { error: 'send them to a place or to a person, not both' };
    if (hasTo) {
      const to = Number(o.toPid);
      if (!Number.isSafeInteger(to) || to <= 0) return { error: 'a profile number names the person to send them to' };
      if (to === ask.pid) return { error: 'that is the same person' };
      ask.toPid = to;
      ask.toName = line(o.toName, 80);
    } else {
      if (!place) return { error: 'say where to send them: a place, or a person' };
      if (place.length > PLACE_MOST) return { error: 'a place is named in at most ' + PLACE_MOST + ' characters' };
      ask.place = place;
    }
  }
  return ask;
}

/* Keeps a staff member's ask for its game server's next turn. Returns the row. */
function askLive(ask, w, now) {
  const s = servers[ask.server];
  age(s, now);
  const row = Object.assign({}, ask, {
    id: crypto.randomBytes(8).toString('hex'), at: now, state: 'waiting', said: '',
    by: String(w.id || ''), byName: line(w.name, 60) || 'staff',
    // The rank the site read from Discord for this sign in, never the page's
    // word; the game server checks it against its own list again.
    byRank: w.admin ? 'admin' : (w.dev ? 'staff' : '')
  });
  s.asks.push(row);
  s.asks = s.asks.slice(-ASKS_KEPT);
  // Asked counts as watching: the next answer tells the server to come back soon.
  s.watched = now;
  return row;
}

/*
  A HOLD'S NOTICE BOARD, TO WHERE IT STANDS ON DEV (Patrick, 28 Dec 2026,
  #10727). Staff at a board on Dev ask for the same hold's board on the live
  server to stand in the same place. It is an ask like the others, but only
  Dev's game server makes one, for a person serve.js has checked on both
  servers; no page can (it is not in ACTS). It holds which board, where, which
  way it faces and why, and the live server checks who asked again and moves
  its own board. Answers { code, body } or { code, error }.
*/
function askBoard(o, w, now) {
  const s = servers.main;
  const hold = String(o.hold || ''), cell = String(o.cell || ''), why = line(o.why, 200);
  const numbers = Array.isArray(o.pos) && o.pos.length === 3 ? o.pos.concat(o.facing) : [];
  if (!/^[a-z]{2,20}$/.test(hold) || !/^[0-9a-f]{1,8}:[^:\/\\\u0000-\u001f]{1,80}\.es[lmp]$/i.test(cell) || !why ||
      numbers.length !== 4 || !numbers.every((n) => typeof n === 'number' && Number.isFinite(n) && Math.abs(n) < 1e7)) {
    return { code: 400, error: 'That is not a place for a notice board.' };
  }
  if (!(s.at > 0) || now - s.at > STALE_MS) return { code: 503, error: 'It is not answering the site right now, so nothing was asked.' };
  age(s, now);
  if (s.asks.some((a) => a.act === 'board' && a.state === 'waiting' && a.place === hold)) return { code: 409, error: 'That board is being moved already.' };
  const row = askLive({ server: 'main', act: 'board', pid: 0, name: '', why, minutes: 0, text: '', item: '', count: 0, place: hold, toPid: 0, toName: '',
                        board: { hold, cell, pos: o.pos.slice(), facing: o.facing } }, w, now);
  return { code: 200, body: { ok: true, id: row.id, state: row.state, said: '' } };
}
/* How it went, for whoever asked. */
function boardAsk(id, w, now) {
  age(servers.main, now);
  const row = servers.main.asks.find((a) => a.act === 'board' && a.id === id && a.by === String(w.id || ''));
  return row ? { code: 200, body: { ok: true, id: row.id, state: row.state, said: row.said } } : { code: 404, error: 'The site no longer has that ask.' };
}

/* The asks on one server, newest first. A look's pack only for whoever asked it. */
function liveAsksFor(server, w, now, all = true) {
  const s = servers[server];
  age(s, now);
  return s.asks.filter((a)=>all || a.by===String(w.id || '')).slice().reverse().map((a) => {
    const out = { id: a.id, act: a.act, pid: a.pid, name: a.name, why: a.why, minutes: a.minutes, text: a.text,
                  item: a.item || '', count: a.count || 0, place: a.place || '', toPid: a.toPid || 0, toName: a.toName || '',
                  byName: a.byName, at: a.at, state: a.state, said: a.said, doneAt: a.doneAt || 0 };
    if (a.look && a.by === String(w.id || '')) out.look = a.look;
    return out;
  });
}

/* Who is on one server for the page, and marks it watched. */
function liveNow(server, now) {
  const s = servers[server];
  s.watched = now;
  return { at: s.at, fresh: s.at > 0 && now - s.at <= STALE_MS, people: s.people.slice() };
}

/*
  Who is speaking now on a server's voice service (#9079), asked of it on
  this box: GET /speakers on the loopback, which the voice service answers
  only there (voice\voice-server.js). Resolves { ok, speakers, why }, never
  rejects. The ports are the services' own (7778 live, 7789 dev);
  THORNSWOOD_VOICE_PORT_MAIN and THORNSWOOD_VOICE_PORT_DEV name others.
*/
function voicePortFor(server) {
  const want = server === 'dev' ? process.env.THORNSWOOD_VOICE_PORT_DEV : process.env.THORNSWOOD_VOICE_PORT_MAIN;
  const n = Number(want);
  if (Number.isInteger(n) && n > 0 && n < 65536) return n;
  return server === 'dev' ? 7789 : 7778;
}
function voiceSpeakers(server) {
  return new Promise((done) => {
    let settled = false;
    const finish = (r) => { if (!settled) { settled = true; done(r); } };
    let req;
    try {
      req = http.request({ host: '127.0.0.1', port: voicePortFor(server), path: '/speakers', method: 'GET', agent: false }, (res) => {
        let text = '';
        res.setEncoding('utf8');
        res.on('data', (d) => { if (text.length < 65536) text += d; });
        res.on('end', () => {
          if (res.statusCode !== 200) { finish({ ok: false, speakers: [], why: 'the voice service answered ' + res.statusCode }); return; }
          let doc = null;
          try { doc = JSON.parse(text); } catch (e) { doc = null; }
          const list = (doc && Array.isArray(doc.speakers)) ? doc.speakers : null;
          if (!list) { finish({ ok: false, speakers: [], why: 'the voice service did not answer properly' }); return; }
          finish({ ok: true, why: '', speakers: list.slice(0, 200).filter((p) => p && Number(p.profileId) > 0).map((p) => ({
            pid: Number(p.profileId), name: line(p.name, 80), mode: line(p.mode, 20)
          })) });
        });
        res.on('error', () => finish({ ok: false, speakers: [], why: 'the voice service stopped answering' }));
      });
      req.setTimeout(1500, () => req.destroy(new Error('no answer in 1.5 seconds')));
      req.on('error', (e) => finish({ ok: false, speakers: [], why: 'the voice service could not be asked: ' + line(e.message, 120) }));
      req.end();
    } catch (e) {
      finish({ ok: false, speakers: [], why: 'the voice service could not be asked: ' + line(e.message, 120) });
    }
  });
}

Object.assign(module.exports, { ACTS, ADMIN_ACTS, ASK_LATE_MS, GIVE_MOST, IDLE_MS, ITEM_MOST, PLACE_MOST, STALE_MS,
                                WATCHED_FOR_MS, WATCHED_MS, voicePortFor });
