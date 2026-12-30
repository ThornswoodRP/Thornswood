/*
  Each Discord account's characters, kept here and nowhere else (#5938).

  A character is a change form on the game server, keyed by a profile id. The
  list saying which ids are somebody's, with each one's slot on the menu, when
  it was last played and for how long, used to live only in the launcher's
  Profile\Characters\profiles.txt, with the ids it had forgotten in
  retired.txt beside it. Reinstall, or sit down at another PC, and that list
  was gone: the launcher minted a new id and the old characters stayed on the
  server with nothing that knew their numbers. Patrick, 12 Nov: "chacrthers,
  saves, and settings should all be cloud saved by the server and linked to
  your discord and not all be saved locally".

  So the list is the account's row in linked.json, the file that already ties
  ids to a Discord account for the game's door:

    chars    [{ id, slot, played, seconds }]  slot -1 is dead for good (#1010),
                                              played is ms since 1970, 0 never
    spare    the id the menu's New character uses next, minted here
    retired  ids forgotten at the menu, never minted or claimed again

  ONE LIST FOR EACH GAME SERVER (#6904). The live server and the dev server
  are two worlds, and a character is a change form in one of them. Until 26
  November the account had one list for both, so the dev menu showed every
  main character as "not on this server", picking one there made a second
  character under the same id in the dev world (Patrick's 678139103, dev
  log 26 Nov 6:20 AM, "Creating character ff00002a"), and the bin on one
  server took a character off the other's menu as well (his 297552318,
  binned on dev on 25 Nov after 62 minutes on main the day before). So main's
  list is those three fields on the row, where it always was, and dev's is
  the same three under dev; nothing on one is ever read for the other. The
  launcher names its server with every ask (channel), and every id is minted
  against both lists of every account, so no id is ever a character on two
  servers again.

  The launcher asks POST /api/play/characters at every Play and after every
  pick, forget and finished session, and draws the menu from the answer.
  Nothing about the list is written on the PC.

  A WIPE EMPTIES ONE SERVER'S LISTS (#7498). scripts\ops\Wipe-Saves.ps1
  starts a server's world over, and until 13 Dec 2026 that was all it did:
  every account's list for that server still named the characters of the
  world it set aside, so after the 29 Nov wipe the launcher's menu offered
  each wiped id with its old play time, the door let each one in as the
  account's into a world where its change form was gone, and the list's
  retired ids would have kept the new world from paying a starting purse
  the old world had paid (#4670). The wipe now
  leaves a request beside linked.json (site\lib\wipes.js) and wipe() here
  takes the list's characters, retired ids and spare off it and keeps their
  numbers in wiped, by the wipe's stamp, so an id of the old world is never
  minted, picked or let in on either server again. The list as it was, slots
  and play time too, is kept there beside the numbers for the 30 days the
  world set aside is (#3620), so undoing the wipe puts it back (unwipe,
  #8959); then forgetWipeDetail takes it off and only the numbers stay. The
  other server's list is not touched.

  Pure: these change the linked object they are handed and touch no file, so
  the route reads linked.json, calls them, and writes it once, with nothing
  awaited between (the check in route's rule), and test-play-characters.js
  runs them alone.
*/

'use strict';

const crypto = require('crypto');

// The slot of a character staff have killed for good: out of the numbered
// slots, so its number is free for New character, and kept so it is shown
// dead and never minted again.
const DEAD = -1;
// The range the launcher minted from, kept so an id from either never meets
// one from the other.
const LOW = 1000;
const SPAN = 2000000000;
// A session longer than a day is a clock change or a launcher left open over
// a reboot, and under a minute is a launch that never got in.
const LEAST_SECONDS = 60;
const MOST_SECONDS = 86400;
// What an account keeps among the ids it holds besides its characters and
// spares: the eight it checked in most recently, as /api/play/join always cut it.
const OTHER_IDS = 8;

function num(n) { const v = Number(n); return isFinite(v) && v > 0 && Math.floor(v) === v ? v : 0; }

/*
  A Discord id as the key of its row, or '' when it is not one. A Discord id
  is digits and nothing else, so a key that is not cannot reach linked.json,
  and no key can name a property every object has (__proto__ and the rest).
*/
function accountKey(d) {
  const key = String(d == null ? '' : d);
  return /^[0-9]{1,25}$/.test(key) ? key : '';
}

/* The game server a launcher names: dev, or main for anything else. */
function serverKey(s) { return String(s == null ? '' : s) === 'dev' ? 'dev' : 'main'; }

/* One server's three fields made whole, on the object that holds them. */
function whole(l) {
  l.chars = (Array.isArray(l.chars) ? l.chars : [])
    .filter((c) => c && num(c.id))
    .map((c) => ({ id: num(c.id), slot: Number(c.slot) === DEAD ? DEAD : num(c.slot),
                   played: num(c.played), seconds: num(c.seconds) }))
    .filter((c) => c.slot !== 0);
  l.spare = num(l.spare);
  l.retired = (Array.isArray(l.retired) ? l.retired : []).map(num).filter((n) => n > 0);
  l.deleting = (Array.isArray(l.deleting) ? l.deleting : []).map(num).filter((n) => l.retired.includes(n));
  // Each wipe of this server and the ids it took off the list (#7498).
  l.wiped = (Array.isArray(l.wiped) ? l.wiped : []).filter((w) => w && typeof w === 'object' && !Array.isArray(w));
  return l;
}

/* Every id a list's wipes took: its characters, retired ids and spare at each wipe. Read only. */
function wipedIds(l) {
  const out = new Set();
  for (const w of ((l && Array.isArray(l.wiped)) ? l.wiped : [])) {
    if (!w || typeof w !== 'object') continue;
    for (const n of (Array.isArray(w.ids) ? w.ids : [])) if (num(n)) out.add(num(n));
  }
  return out;
}

/* The account's row, with both servers' lists made whole. */
function rowOf(linked, d) {
  const key = accountKey(d);
  if (!key) throw new Error('not a Discord id');
  if (!linked[key] || typeof linked[key] !== 'object') linked[key] = { id: key };
  const row = linked[key];
  whole(row);
  if (!row.dev || typeof row.dev !== 'object' || Array.isArray(row.dev)) row.dev = {};
  whole(row.dev);
  if (!Array.isArray(row.profiles)) row.profiles = [];
  return row;
}

/* The list of one server on a row rowOf made whole: main's on the row, dev's under dev. */
function listOf(row, srv) { return serverKey(srv) === 'dev' ? row.dev : row; }

/* Whether an id is a character, the spare or retired on a list. */
function onList(l, id) {
  return l.spare === id || l.retired.indexOf(id) >= 0 || l.chars.some((c) => c.id === id);
}

/* Every id any account holds, has as a character or a spare, or retired, or a wipe took, on either server. */
function takenIds(linked) {
  const all = new Set();
  for (const d of Object.keys(linked)) {
    const r = linked[d] || {};
    for (const n of (Array.isArray(r.profiles) ? r.profiles : [])) if (num(n)) all.add(num(n));
    for (const l of [r, (r.dev && typeof r.dev === 'object') ? r.dev : {}]) {
      for (const c of (Array.isArray(l.chars) ? l.chars : [])) if (c && num(c.id)) all.add(num(c.id));
      for (const n of (Array.isArray(l.retired) ? l.retired : [])) if (num(n)) all.add(num(n));
      if (num(l.spare)) all.add(num(l.spare));
      for (const n of wipedIds(l)) all.add(n);
    }
  }
  return all;
}

/*
  An id nobody holds, has had or has retired, at random over the launcher's
  old range. Random rather than counted: every launcher once counted from the
  same start, and two people got the same character (Chars.NextProfileId
  said why). Here the site sees every account, so the id is checked against
  all of them and not one install's list.
*/
function mintId(linked, rand) {
  const taken = takenIds(linked);
  const pick = rand || ((n) => crypto.randomInt(n));
  for (let i = 0; i < 64; i++) {
    const id = LOW + pick(SPAN);
    if (!taken.has(id)) return id;
  }
  // Sixty-four in a row does not happen; something already in use is worse.
  let high = LOW;
  for (const n of taken) if (n > high) high = n;
  return high + 1;
}

/* The lowest slot number no character holds, 1 on an empty list. */
function nextSlot(chars) {
  let n = 1;
  while (chars.some((c) => c.slot === n)) n++;
  return n;
}

/*
  A character numbered above the allowance moves into the lowest free number
  at or below it, lowest number first; one at or below never moves, so the
  menu's fixed slots stay where the person left them (Patrick, 20 Sep). The
  launcher's Slots.Tidy rule, here because the list is here. Returns what
  moved, in words.
*/
function tidySlots(chars, allowance) {
  const moved = [];
  if (!(allowance > 0)) return moved;
  const taken = new Set(chars.filter((c) => c.slot >= 1 && c.slot <= allowance).map((c) => c.slot));
  const above = chars.filter((c) => c.slot > allowance).sort((a, b) => a.slot - b.slot);
  for (const c of above) {
    let free = 1;
    while (free <= allowance && taken.has(free)) free++;
    if (free > allowance) break;
    moved.push('character ' + c.id + ' from slot ' + c.slot + ' to slot ' + free);
    c.slot = free;
    taken.add(free);
  }
  return moved;
}

/*
  The ids an account holds (profiles), which /api/play/owns and the join
  route read to say whose an id is: every id it has as a character or a
  spare on either server, and the eight other ids it checked in most
  recently, in the order it had them. A character never falls off it however
  many spares came and went. The game's doors read the lists themselves
  (doorIds, #6906), not this.
*/
function keepProfiles(profiles, row) {
  const own = new Set();
  for (const l of [row, (row.dev && typeof row.dev === 'object') ? row.dev : {}]) {
    for (const c of (Array.isArray(l.chars) ? l.chars : [])) if (c && num(c.id)) own.add(num(c.id));
    if (num(l.spare)) own.add(num(l.spare));
  }
  const list = profiles.map(num).filter((n) => n > 0);
  const others = list.filter((n) => !own.has(n)).slice(-OTHER_IDS);
  const keep = new Set(others);
  for (const n of own) keep.add(n);
  const out = [];
  for (const n of list) if (keep.has(n) && out.indexOf(n) < 0) out.push(n);
  for (const n of own) if (out.indexOf(n) < 0) out.push(n);
  return out;
}

/*
  The ids one server's door lets in for an account (#6906): the characters
  on that server's list and its spare, the id New character makes next. Not
  the account's whole profiles list, which is every id it ever checked in on
  either server and is about who owns an id, not which world it is in: the
  door read that, so main let in a dev character and dev a main one, and the
  launcher's pick made a second character under the id in the other world.
  Read only; a row from linked.json as it is, not made whole.
*/
function doorIds(row, srv) {
  const r = (row && typeof row === 'object') ? row : {};
  const l = serverKey(srv) === 'dev' ? ((r.dev && typeof r.dev === 'object' && !Array.isArray(r.dev)) ? r.dev : {}) : r;
  const out = [];
  for (const c of (Array.isArray(l.chars) ? l.chars : [])) {
    const id = c ? num(c.id) : 0;
    if (id && out.indexOf(id) < 0) out.push(id);
  }
  const spare = num(l.spare);
  if (spare && out.indexOf(spare) < 0) out.push(spare);
  return out;
}

/*
  The ids one server's list has forgotten (#4670). Never let in and never
  minted again, but each is a character that still stands in that server's
  world with what it was handed, so the game counts them for the starting
  purse, paid to as many of an account's characters as it has slots
  (#8982): forgetting a character and making the next one does not pay it
  again.
*/
function retiredIds(row, srv) {
  const r = (row && typeof row === 'object') ? row : {};
  const l = serverKey(srv) === 'dev' ? ((r.dev && typeof r.dev === 'object' && !Array.isArray(r.dev)) ? r.dev : {}) : r;
  const out = [];
  for (const n of (Array.isArray(l.retired) ? l.retired : [])) {
    const id = num(n);
    if (id && out.indexOf(id) < 0) out.push(id);
  }
  return out;
}

/*
  One server's list for the account made right before it is answered or
  written: the dead out of their slots, any an admin brought back into a free
  one, the slots tidied to the allowance when the site knows it, a spare
  minted when there is none, and every character and spare of both servers
  among the ids the account holds. how is { slots, pk(id), revived(id), rand }. Returns lines
  for the launcher's log.
*/
function settle(linked, d, srv, how) {
  const row = rowOf(linked, d);
  const list = listOf(row, srv);
  const said = [];
  const dead = [], raised = [];
  for (const c of list.chars) {
    if (c.slot > 0 && how.pk && how.pk(c.id)) { dead.push(c.id + ' from slot ' + c.slot); c.slot = DEAD; }
  }
  for (const c of list.chars) {
    if (c.slot === DEAD && how.revived && how.revived(c.id)) { c.slot = nextSlot(list.chars); raised.push(c.id + ' to slot ' + c.slot); }
  }
  if (dead.length) said.push('Staff have killed ' + (dead.length === 1 ? 'a character' : dead.length + ' characters') +
    ' for good, so the slot is free for a new one: character ' + dead.join(', character ') + '.');
  if (raised.length) said.push('An admin undid the PK of ' + (raised.length === 1 ? 'a character' : raised.length + ' characters') +
    ', so it can be played again: character ' + raised.join(', character ') + '.');
  const moved = tidySlots(list.chars, how.slots);
  if (moved.length) said.push('Slots tidied for an allowance of ' + how.slots + ': ' + moved.join(', ') + '.');
  const ids = list.chars.map((c) => c.id);
  if (!list.spare || ids.indexOf(list.spare) >= 0 || list.retired.indexOf(list.spare) >= 0) {
    list.spare = 0;
    list.spare = mintId(linked, how.rand);
  }
  row.profiles = keepProfiles(row.profiles, row);
  return said;
}

/*
  The person picked a character at one server's menu. The spare becomes a
  character in the lowest free slot (settle mints the next spare); one of
  theirs has its date moved; on main, an id the door already has against
  this account and the list does not (checked in before this list existed
  here) is added. An id on the other server's list is that world's
  character and never this one's. Anything else is not theirs. Returns null,
  or why not.

  slots is the account's allowance (roster.js slotsFor). The spare is a new
  character, so it is refused once the live characters fill every slot:
  the menu hides New character then, and a pick sent past it must not add
  one (#10656). Characters already over a lowered allowance stay, for
  tidySlots; a character dead for good holds no slot.
*/
function choose(linked, d, srv, pid, now, slots) {
  const row = rowOf(linked, d);
  const list = listOf(row, srv);
  const other = listOf(row, serverKey(srv) === 'dev' ? 'main' : 'dev');
  const id = num(pid);
  if (!id) return 'no character was named';
  const have = list.chars.find((c) => c.id === id);
  // Dead for good is played on in the Soul Cairn (#7475): the pick is kept,
  // and the character stays in no slot.
  if (have) { have.played = now; return null; }
  if (list.retired.indexOf(id) >= 0) return 'that character was deleted';
  // A character of a world a wipe set aside (#7498), on this server or the other.
  if (wipedIds(list).has(id) || wipedIds(other).has(id)) return 'that character went with a wipe of its server\'s world';
  if (onList(other, id)) return 'that character is on the other server';
  if (id !== list.spare && (serverKey(srv) === 'dev' || row.profiles.map(num).indexOf(id) < 0 ||
      Object.keys(linked).some((d) => retiredIds(linked[d], srv).includes(id)))) {
    return 'that character is not this account\'s';
  }
  if (id === list.spare && slots > 0 && list.chars.filter((c) => c.slot > 0).length >= slots) {
    return 'every character slot is taken';
  }
  list.chars.push({ id, slot: nextSlot(list.chars), played: now, seconds: 0 });
  if (id === list.spare) list.spare = 0;
  return null;
}

/* A finished stretch of play on one character of one server: its time and date. */
function played(linked, d, srv, pid, seconds, now) {
  const list = listOf(rowOf(linked, d), srv);
  const c = list.chars.find((x) => x.id === num(pid));
  if (!c) return 'that character is not this account\'s';
  const s = Math.floor(Number(seconds));
  if (!(s >= LEAST_SECONDS && s <= MOST_SECONDS)) return 'not a stretch of play worth counting';
  c.seconds += s;
  c.played = now;
  return null;
}

/*
  The bin at one server's menu: the character leaves that server's list and
  its id is retired there, so it is never minted or picked again. The other
  server's list is not touched. The character itself stays on the game
  server, as it always did. The spare is never forgotten; it was never a
  character.
*/
function forget(linked, d, srv, pid) {
  const list = listOf(rowOf(linked, d), srv);
  const id = num(pid);
  const at = list.chars.findIndex((c) => c.id === id);
  if (at < 0) return 'that character is not this account\'s';
  list.chars.splice(at, 1);
  if (list.retired.indexOf(id) < 0) list.retired.push(id);
  return null;
}

/*
  A permanent deletion is a distinct, owner-authenticated request. The
  game server consumes it offline using the existing register release.
*/
function requestDeletion(linked, d, srv, pid, typed, name) {
  const list = listOf(rowOf(linked, d), srv);
  const id = num(pid);
  if (list.deleting.includes(id)) return null;
  if (!list.chars.some((c) => c.id === id)) return 'that character is not this account’s';
  // Older accounts may contain overlapping profile numbers. Deletion must
  // never clear another account's character even if the caller holds it too.
  if (Object.keys(linked).some((k) => k !== accountKey(d) && doorIds(linked[k], srv).includes(id)))
    return 'staff must resolve the conflicting character ownership first';
  if (typeof name !== 'string') return 'the server could not confirm the character’s name yet';
  if (typeof typed !== 'string' || typed !== (name || 'Unnamed character')) return 'type the character’s exact name to confirm';
  const refused = forget(linked, d, srv, id);
  if (refused) return refused;
  list.deleting.push(id);
  return null;
}

/* The door has already retired these ids; only the named world can clear
   requests after its offline save and register release are complete. */
function deletionQueue(linked, srv, finished) {
  const done = new Set(finished);
  const pending = new Set();
  let changed = false;
  for (const d of Object.keys(linked)) {
    if (!accountKey(d) || !linked[d] || typeof linked[d] !== 'object') continue;
    const row = linked[d];
    const list = serverKey(srv) === 'dev' ? row.dev : row;
    if (!list || !Array.isArray(list.deleting)) continue;
    const left = list.deleting.filter((n) => !done.has(n));
    if (left.length !== list.deleting.length) { list.deleting = left; changed = true; }
    for (const id of left) {
      if (num(id) && Array.isArray(list.retired) && list.retired.includes(id)) pending.add(id);
    }
  }
  return { changed, pending: Array.from(pending) };
}

/*
  An id the join route hands from an account that has left the Discord to
  the account that checked in with it (/api/play/join, hasLeft): the
  character moves with it on whichever server's list holds it, into the
  lowest free slot, so the door, which reads the lists (#6906), lets it in
  on the new account's standing as it did when the door read profiles. Both
  rows as linked.json holds them; returns whether anything moved.
*/
function takeOver(from, to, pid) {
  const id = num(pid);
  if (!id || !from || typeof from !== 'object' || !to || typeof to !== 'object') return false;
  let moved = false;
  for (const srv of ['main', 'dev']) {
    if (srv === 'dev' && (!from.dev || typeof from.dev !== 'object' || Array.isArray(from.dev))) continue;
    const a = whole(listOf(from, srv));
    const at = a.chars.findIndex((c) => c.id === id);
    if (at < 0) continue;
    const c = a.chars.splice(at, 1)[0];
    if (srv === 'dev' && (!to.dev || typeof to.dev !== 'object' || Array.isArray(to.dev))) to.dev = {};
    const b = whole(listOf(to, srv));
    if (!b.chars.some((x) => x.id === id)) {
      b.chars.push({ id, slot: c.slot === DEAD ? DEAD : nextSlot(b.chars), played: c.played, seconds: c.seconds });
    }
    moved = true;
  }
  return moved;
}

/*
  A wipe of one server's world (#7498): on every account's list for that
  server, the characters, the retired ids and the spare go, their numbers
  kept in wiped under the wipe's stamp, and the list is left empty. The next ask mints a new
  spare (settle), and each id taken stays taken (takenIds) and refused
  (choose) on both servers. The retired ids go with them because each paid
  its account's starting purse in the world set aside (#4670), and the new
  world has paid nobody's. Two things stay: a character picked after the
  wipe (played after at), which is the new world's, and a list this wipe
  already took, so taking the same request twice changes nothing. The
  other server's list is not touched. Returns how many accounts lost a list
  and how many characters went.

  The list as it was goes under the stamp too (chars with their slots and
  play time, retired, spare, deleting), so undoing the wipe puts it back
  (unwipe, #8959). It is kept for as long as the world set aside is, 30
  days from at (server-log.js deletes that copy by its stamp, #3620), and
  then forgetWipeDetail takes it off and only the ids stay.
*/
function wipe(linked, srv, stamp, at) {
  const key = serverKey(srv);
  const out = { accounts: 0, characters: 0 };
  for (const d of Object.keys(linked)) {
    if (!accountKey(d) || !linked[d] || typeof linked[d] !== 'object' || Array.isArray(linked[d])) continue;
    const gone = wipeList(listOf(rowOf(linked, d), key), stamp, at, false);
    if (gone < 0) continue;
    out.accounts++;
    out.characters += gone;
  }
  return out;
}

/*
  One list taken by the wipe of stamp: how many characters went, or -1 when
  it was left (taken already, or nothing on it). With always, a list with
  nothing on it still gets its (empty) record, so an undo that put a list
  back knows it did, and taking its request again changes nothing.
*/
function wipeList(list, stamp, at, always) {
  if (list.wiped.some((w) => w.stamp === stamp)) return -1;
  const gone = list.chars.filter((c) => !(c.played > at));
  if (!always && !gone.length && !list.retired.length && !list.spare) return -1;
  const ids = gone.map((c) => c.id).concat(list.retired, list.spare ? [list.spare] : []);
  list.wiped.push({ stamp, at, ids: ids.filter((n, i) => ids.indexOf(n) === i),
                    chars: gone.map((c) => ({ id: c.id, slot: c.slot, played: c.played, seconds: c.seconds })),
                    retired: list.retired.slice(), spare: list.spare, deleting: list.deleting.slice() });
  list.chars = list.chars.filter((c) => c.played > at);
  list.retired = [];
  list.deleting = [];
  list.spare = 0;
  return gone.length;
}

// How long a wipe keeps the list it took: as long as the world set aside is kept (#3620).
const WIPE_KEEP_MS = 30 * 86400000;

/*
  Undoing a wipe (#8959). Wipe-Saves.ps1 -Undo sets the world the wipe
  started aside under a stamp of its own (stamp here) and puts back the
  world set aside at undoes. So on every account's list for that server:
  what the fresh world made goes exactly as a wipe takes it, under stamp,
  so its ids are never minted or let in again; then the list kept under
  undoes is put back whole, slots and play time included, and that record
  leaves wiped, since its ids are on the list again. Refused for a list
  that a later wipe than undoes took (other than this one), because the
  world that wipe set aside is the one undoing would have to bring back;
  and a record with no list kept (a wipe from before #8959, or one past
  its 30 days) is left as it is and counted. Taking the same request twice
  changes nothing: the wipe under stamp is kept once, and undoes's record is
  gone. Returns the counts.
*/
function unwipe(linked, srv, undoes, stamp, at) {
  const key = serverKey(srv);
  const out = { accounts: 0, characters: 0, later: 0, unkept: 0 };
  for (const d of Object.keys(linked)) {
    if (!accountKey(d) || !linked[d] || typeof linked[d] !== 'object' || Array.isArray(linked[d])) continue;
    const list = listOf(rowOf(linked, d), key);
    const w = list.wiped.find((x) => x.stamp === undoes);
    // No record of undoes (put back already, or never taken): only what the fresh world made goes.
    if (!w) { wipeList(list, stamp, at, false); continue; }
    if (list.wiped.some((x) => x !== w && x.stamp !== stamp && Number(x.at) > Number(w.at))) { out.later++; wipeList(list, stamp, at, false); continue; }
    if (!Array.isArray(w.chars)) { out.unkept++; wipeList(list, stamp, at, false); continue; }
    // What the fresh world made goes first, with a record even when empty, so this is done once.
    wipeList(list, stamp, at, true);
    const back = w.chars.map((c) => ({ id: num(c.id), slot: Number(c.slot) === DEAD ? DEAD : num(c.slot), played: num(c.played), seconds: num(c.seconds) }))
      .filter((c) => c.id && c.slot !== 0 && !list.chars.some((x) => x.id === c.id));
    list.chars = back.concat(list.chars);
    list.retired = (Array.isArray(w.retired) ? w.retired : []).map(num).filter((n) => n > 0);
    list.deleting = (Array.isArray(w.deleting) ? w.deleting : []).map(num).filter((n) => list.retired.includes(n));
    if (!list.spare) list.spare = num(w.spare);
    list.wiped = list.wiped.filter((x) => x !== w);
    out.accounts++;
    out.characters += back.length;
  }
  return out;
}

/*
  A wipe's kept list goes once its world copy has (#8959): every record in
  wiped older than WIPE_KEEP_MS at now keeps only its stamp, at and ids,
  which stay so no wiped id is minted again. Returns how many records it
  trimmed, so the caller writes linked.json only when it changed.
*/
function forgetWipeDetail(linked, now) {
  let n = 0;
  for (const d of Object.keys(linked)) {
    const r = linked[d];
    if (!accountKey(d) || !r || typeof r !== 'object' || Array.isArray(r)) continue;
    for (const l of [r, (r.dev && typeof r.dev === 'object' && !Array.isArray(r.dev)) ? r.dev : null]) {
      if (!l || !Array.isArray(l.wiped)) continue;
      for (const w of l.wiped) {
        if (!w || typeof w !== 'object' || !(Number(w.at) + WIPE_KEEP_MS <= now)) continue;
        if (!('chars' in w || 'retired' in w || 'spare' in w || 'deleting' in w)) continue;
        delete w.chars; delete w.retired; delete w.spare; delete w.deleting;
        n++;
      }
    }
  }
  return n;
}

/* What the launcher is told about one server: its characters in slot order, then the dead. */
function answer(linked, d, srv, slots) {
  const list = listOf(rowOf(linked, d), srv);
  const live = list.chars.filter((c) => c.slot > 0).sort((a, b) => a.slot - b.slot);
  const dead = list.chars.filter((c) => c.slot === DEAD);
  return { ok: true, server: serverKey(srv), slots: slots || 0, spare: list.spare,
           chars: live.concat(dead).map((c) => ({ id: c.id, slot: c.slot, played: c.played, seconds: c.seconds })) };
}

module.exports = { accountKey, answer, choose, deletionQueue, requestDeletion, DEAD, doorIds, forget, forgetWipeDetail, keepProfiles, mintId, played, retiredIds, rowOf, serverKey, settle, takeOver, tidySlots, unwipe, wipe, wipedIds, WIPE_KEEP_MS };
