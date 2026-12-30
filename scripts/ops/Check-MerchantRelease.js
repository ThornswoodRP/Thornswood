'use strict';
/*
  #5042. Read two private, offline snapshots of Main's world, one on each
  side of an authorized deletion and normal restart. Never point this at a
  running server. The operator must check the restart and snapshot provenance
  separately. No connection, export, deletion, write or restart happens here.

    node scripts/ops/Check-MerchantRelease.js <evidence directory>

  deleted-characters.json is a copy of the one request (profiles and/or
  actors, as in release-of-deleted-characters.ts). Each of before/ and after/
  contains the same release's private/merchant-ledger.json and its .initialized
  marker, plus changeForms/ and its export.json manifest from scripts/vps/world.js.
  Use the checkout with the roster for both snapshots. Keep all inputs private.

  Counts are traders, not duplicate occurrences in the same transaction.
  0 = each requested identity matched a real character and a trader in both
      stores before. Those characters were removed. Affected ledger entries
      advanced without losing stock or gold, and affected copies agree with
      the cleared ledger. Use a quiet interval, before IDs can be reused.
  2 = a match remains,
  3 = insufficient positive evidence, 1 = unreadable or inconsistent evidence.
*/
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { isDeepStrictEqual } = require('node:util');
const { isFormId, formIdOf } = require('../../game/form-id');
const commissions = require('../../game/merchant-commission-state');
const roster = require('../../game/data/merchant-roster.json');
// world.js exports every stored form, even those the engine stopped loading.
// These are the exact reference/base pairs removed from the ea62bae9b roster
// in de3effea3. They never count as current ledger entries or proof of release.
const oldPairs = require('./merchant-copies-revision-7.json');
const dropped = new Map(oldPairs);
const live = require('../../records/mongodb.json').servers.find(s => s.name === 'live').database;

const hash = bytes => crypto.createHash('sha256').update(bytes).digest('hex');
const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const positive = n => Number.isSafeInteger(n) && n > 0;
const decode = bytes => new TextDecoder('utf-8', { fatal: true }).decode(bytes);
function check(ok) {
  if (!ok) throw new Error('Incomplete merchant evidence');
}
function directory(dir) {
  check(fs.lstatSync(dir).isDirectory());
  return dir;
}
function bytesAt(file) {
  // Open once. Inspect and read that descriptor, never reopen a checked
  // path. Some platforms have no O_NOFOLLOW, so verify the directory
  // entry against the open descriptor before trusting the bytes.
  const fd = fs.openSync(file, fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW || 0) |
                               (fs.constants.O_NONBLOCK || 0));
  try {
    const stat = fs.fstatSync(fd, { bigint: true });
    check(stat.isFile() && stat.nlink === 1n);
    const unchanged = entry => entry.isFile() && entry.nlink === 1n &&
      entry.dev === stat.dev && entry.ino === stat.ino && entry.size === stat.size &&
      entry.mtimeNs === stat.mtimeNs && entry.ctimeNs === stat.ctimeNs;
    check(unchanged(fs.lstatSync(file, { bigint: true })));
    const bytes = fs.readFileSync(fd);
    check(BigInt(bytes.length) === stat.size && unchanged(fs.lstatSync(file, { bigint: true })));
    return bytes;
  } finally {
    fs.closeSync(fd);
  }
}
const read = file => JSON.parse(decode(bytesAt(file)));

function owners(list) {
  check(object(list) && Array.isArray(list.profiles) && list.profiles.every(positive));
  const profiles = new Set(list.profiles);
  const actors = list.actors === undefined ? [] : list.actors;
  check(Array.isArray(actors) && actors.every(isFormId) && (profiles.size || actors.length));
  const ids = new Set(actors);
  // Release-List.ps1 marks saves done for actor-only requests. Never use a
  // request that has already acknowledged the merchant step.
  check(list.done === undefined || (object(list.done) && Object.values(list.done).every(positive) &&
        !Object.hasOwn(list.done, 'merchants')));
  return { ids, profiles, done: Object.values(list.done || {}),
           match: (actor, profile) => ids.has(actor) || profiles.has(profile) };
}

// packIds in small-helpers.ts keeps both the row's and the entry's base
// as the same plugin descriptor, a raw number, or "made" for a brewed item.
function goods(snapshot) {
  check(Number.isSafeInteger(snapshot.purse) && snapshot.purse >= 0 && snapshot.purse <= 2147483647 &&
        Array.isArray(snapshot.stock));
  for (const row of snapshot.stock) {
    check(object(row) && positive(row.count) && row.count <= 2147483647 &&
          typeof row.name === 'string' && row.name);
    const id = row.baseId;
    check((positive(id) && id <= 0xffffffff && id !== 15) ||
          (id === 'made' && object(row.entry?.made)) ||
          (typeof id === 'string' && /^[1-9a-f][0-9a-f]{0,5}:[^:\\/*?"<>|]+\.es[mpl]$/i.test(id) &&
           id.toLowerCase() !== 'f:skyrim.esm'));
    if (row.entry !== undefined) {
      check(object(row.entry) && row.entry.baseId === id && row.entry.count === row.count);
    }
  }
}

// Only the owner fields are relevant. A stock item's packed plugin descriptor,
// price or count is never a customer, even if it contains the same number.
function snapshotNames(snapshot, belongs) {
  check(object(snapshot));
  let found = false;
  if (snapshot.supply !== undefined) {
    check(object(snapshot.supply));
    for (const [key, stamp] of Object.entries(snapshot.supply)) {
      const row = JSON.parse(key);
      check(Array.isArray(row) && row.length === 3 && isFormId(row[0]) &&
            positive(row[1]) && row[1] <= 2147483647 && typeof row[2] === 'string' && row[2] &&
            JSON.stringify(row) === key && positive(stamp));
      if (belongs([row[0], '', row[1]])) found = true;
    }
  }
  const books = snapshot.commissions;
  if (books !== undefined) {
    check(object(books) && [1, 2].includes(books.v) && Number.isSafeInteger(books.serial) &&
          books.serial >= 0 && object(books.held) && object(books.cool));
    // The cooldown parser also accepts v2 cadences and abandonment waits.
    // Held items may still be packed by plugin until the engine loads them.
    commissions.read({ ...books, held: {} });
    for (const book of [books.held, books.cool]) {
      for (const [key, value] of Object.entries(book)) {
        const pair = JSON.parse(key);
        check(Array.isArray(pair) && pair.length === 2 && commissions.ownerString(pair[0]) &&
              typeof pair[1] === 'string' && pair[1]);
        if (book === books.held) {
          check(object(value) && value.owner === pair[0] && value.job === pair[1] &&
                !Object.hasOwn(books.cool, key) && JSON.stringify(pair) === key);
        }
        if (belongs(JSON.parse(pair[0]))) found = true;
      }
    }
  }
  return found;
}

function names(state, reference, base, belongs) {
  check(object(state) && state.version === 1 && state.reference === reference && state.base === base &&
        (state.revision === undefined || (Number.isSafeInteger(state.revision) && state.revision >= 0)) &&
        state.giver == null);
  goods(state);
  const direct = snapshotNames(state, belongs);
  const p = state.pending;
  if (p == null) return direct;
  check(object(p) && [3, 4, 5, 6].includes(p.version) && ['debit', 'credit'].includes(p.phase) &&
        p.reference === reference && p.base === base && commissions.owner(p.human) &&
        positive(p.sequence) && p.sequence < Number.MAX_SAFE_INTEGER &&
        typeof p.world === 'string' && p.world && typeof p.id === 'string' && p.id &&
        object(p.previous) && object(p.next) && object(p.terms) && p.terms.kind === p.kind &&
        ['buy', 'sell', 'supply', 'restock', 'fund', 'commission'].includes(p.kind));
  const human = p.human;
  const receipt = sequence => JSON.stringify({ actor: human.desc, profile: human.profileId, sequence });
  const compact = p.phase === 'credit' && p.expected === undefined && p.debit === undefined &&
                  p.previous.purse === undefined && p.previous.stock === undefined;
  check(p.debitReceipt === receipt(p.sequence) && p.finalReceipt === receipt(p.sequence + 1) &&
        (compact ? p.expectedReceipt === undefined :
          p.expectedReceipt === (p.sequence === 1 ? 'null' : receipt(p.sequence - 1))));
  if (!compact) goods(p.previous);
  goods(p.next);
  // At debit the purse still holds previous. At credit the merchant already
  // has next. A different balance or owner book is not a usable projection.
  const current = p.phase === 'credit' ? p.next : p.previous;
  check(current.purse === state.purse && isDeepStrictEqual(current.stock, state.stock) &&
        isDeepStrictEqual(current.supply ?? {}, state.supply ?? {}) &&
        isDeepStrictEqual(current.commissions ?? commissions.empty(), state.commissions ?? commissions.empty()));
  // Even when the direct owner matched, validate both saved snapshots. The
  // previous book can be the only place a different customer's key survives.
  const previous = snapshotNames(p.previous, belongs);
  const next = snapshotNames(p.next, belongs);
  const customer = belongs(JSON.parse(commissions.owner(human)));
  return direct || previous || next || customer;
}

function inspect(dir, request) {
  const priv = directory(path.join(directory(dir), 'private'));
  const ledger = read(path.join(priv, 'merchant-ledger.json'));
  check(decode(bytesAt(path.join(priv, 'merchant-ledger.initialized'))).trim() === '1');
  check(object(ledger) && ledger.version === 2 && object(ledger.entries) &&
        ledger.sha256 === hash(JSON.stringify([ledger.version, ledger.entries])));
  const history = new Map(roster.history);
  const active = new Set(roster.merchants.map(m => m.reference));
  check(history.size === roster.history.length && history.size === Object.keys(ledger.entries).length);
  check(dropped.size === oldPairs.length && oldPairs.every(([ref]) => !history.has(ref)));
  const group = () => ({ entries: 0, copies: 0, ledgerMatches: 0, copyMatches: 0 });
  const counts = { active: group(), retired: group(), dropped: { copies: 0, copyMatches: 0 } };
  const bucket = ref => dropped.has(ref) ? counts.dropped : active.has(ref) ? counts.active : counts.retired;
  // A request can include several characters. Positives from unrelated
  // customers or traders do not prove that a ledger row and its copy cleared.
  const matches = new Set(), paired = new Map(), ownersByActor = new Map();
  const entries = new Map(), copies = new Map();
  function record(ref, state, copy) {
    const hit = names(state, ref, history.get(ref) ?? dropped.get(ref), ([actor, plugin, profile]) => {
      if (!request.match(plugin ? 0 : actor, profile)) return false;
      // Placed forms can be left over under a profile but cannot witness a
      // runtime character's deletion.
      if (!plugin) {
        const key = JSON.stringify([ref, actor, profile]);
        if (!ownersByActor.has(actor)) ownersByActor.set(actor, new Set());
        ownersByActor.get(actor).add(profile);
        if (!copy) matches.add(key);
        else if (matches.has(key)) paired.set(actor, profile);
      }
      return true;
    });
    (copy ? copies : entries).set(ref, { state, hit });
    if (hit) bucket(ref)[copy ? 'copyMatches' : 'ledgerMatches']++;
  }
  for (const ref of history.keys()) {
    check(Object.hasOwn(ledger.entries, ref));
    const state = ledger.entries[ref];
    if (state === null) continue;
    bucket(ref).entries++;
    record(ref, state, false);
  }

  const manifest = read(path.join(dir, 'export.json'));
  const forms = directory(path.join(dir, 'changeForms'));
  const files = fs.readdirSync(forms, { withFileTypes: true });
  check(object(manifest) && manifest.db === live && positive(manifest.count) &&
        object(manifest.forms) && manifest.count === Object.keys(manifest.forms).length &&
        files.length === manifest.count && typeof manifest.exported === 'string' &&
        new Date(manifest.exported).toISOString() === manifest.exported);
  const runtime = new Map();
  for (const file of files) {
    // Only open actual directory entries. Never build a path from a ledger
    // identity, a form field or the manifest's keys.
    check(file.isFile() && file.name.endsWith('.json') && Object.hasOwn(manifest.forms, file.name));
    const bytes = bytesAt(path.join(forms, file.name));
    check(hash(bytes) === manifest.forms[file.name]);
    const form = JSON.parse(decode(bytes));
    check(object(form) && typeof form.formDesc === 'string' &&
          /^[0-9a-f]{1,8}(:[^:\\/*?"<>|]+)?$/.test(form.formDesc) &&
          file.name === form.formDesc.replace(':', '_') + '.json' && object(form.dynamicFields) &&
          (form.recType === 0 || form.recType === 1) && typeof form.isDeleted === 'boolean' &&
          typeof form.isDisabled === 'boolean' && Number.isInteger(form.profileId) &&
          form.profileId >= -1 && form.profileId <= 2147483647);
    const id = formIdOf(form.formDesc);
    if (form.profileId > 0) check(id && form.recType === 1);
    if (id) {
      check(!runtime.has(id) && typeof form.baseDesc === 'string' && form.baseDesc);
      // Offline characters can be disabled. Only deletion clears their
      // profile and properties (MpObjectReference::Delete, #9567).
      runtime.set(id, { profile: form.profileId, base: form.baseDesc, deleted: form.isDeleted,
        tombstone: form.isDeleted && form.recType === 1 && form.profileId === -1 &&
                   !Object.keys(form.dynamicFields).length });
    }
    const state = form.dynamicFields.thornswoodMerchant;
    if (state == null) continue;
    const ref = form.formDesc;
    const expected = history.get(ref) ?? dropped.get(ref);
    check(expected && expected === form.baseDesc && !copies.has(ref) &&
          form.recType === 1 && form.profileId === -1 && !form.isDeleted);
    bucket(ref).copies++;
    record(ref, state, true);
  }
  return { time: Date.parse(manifest.exported), counts, entries, copies, runtime, paired, ownersByActor };
}

// Every requested actor needs its own positive pair, and each requested
// profile needs one of its real characters in both stores at one trader.
// Profile deletion must also remove siblings with no merchant business.
function removed(request, before, after) {
  const actors = new Set(), profiles = new Set();
  for (const [id, person] of before.runtime) {
    if (person.deleted || person.profile <= 0) continue;
    const now = after.runtime.get(id);
    if (!request.match(id, person.profile)) {
      // A fresh world with the traders copied across is not a release.
      if (!now || now.deleted || now.profile !== person.profile) return false;
      continue;
    }
    if (now && (!now.tombstone || person.base !== now.base)) return false;
    if (before.paired.get(id) === person.profile) {
      actors.add(id);
      profiles.add(person.profile);
    }
  }
  for (const [id, owners] of before.ownersByActor) {
    // Stale owner data or an ID shared with a different profile cannot
    // witness a deletion even if another trader has a genuine match.
    const person = before.runtime.get(id);
    if (!person || person.deleted || owners.size !== 1 || !owners.has(person.profile)) return false;
  }
  for (const person of after.runtime.values()) {
    if (request.profiles.has(person.profile)) return false;
  }
  return [...request.ids].every(id => actors.has(id)) && [...request.profiles].every(id => profiles.has(id));
}

// Re-exporting an old world also produces a fresh timestamp. The release
// advances the revision of each ledger row it changes, and replaces every
// affected saved copy from that ledger, including a retired trader's stale
// copy. A copy-only repair does not advance the ledger a second time.
function advanced(before, after) {
  for (const [ref, was] of before.entries) {
    const now = after.entries.get(ref);
    if (!now || (now.state.revision || 0) < (was.state.revision || 0) + Number(was.hit)) return false;
    if ((now.state.revision || 0) === (was.state.revision || 0) &&
        !isDeepStrictEqual(was.state, now.state)) return false;
    if (was.hit && (now.state.purse !== was.state.purse ||
                    !isDeepStrictEqual(now.state.stock, was.state.stock))) return false;
  }
  // There is no live trader to rewrite a dropped copy. Neither a missing
  // copy nor a changed one can be credited to the release.
  if (before.counts.dropped.copies !== after.counts.dropped.copies) return false;
  for (const [ref, was] of before.copies) {
    const now = after.copies.get(ref);
    if (dropped.has(ref)) {
      if (!now || !isDeepStrictEqual(was.state, now.state)) return false;
      continue;
    }
    if (!now || (now.state.revision || 0) < (was.state.revision || 0)) return false;
    if (was.hit && !isDeepStrictEqual(now.state, after.entries.get(ref)?.state)) return false;
  }
  return true;
}

// Return only fixed labels and aggregate numbers, including on parse and I/O
// errors. JSON.parse and filesystem exceptions can contain private data.
function verify(dir) {
  try {
    const request = owners(read(path.join(directory(dir), 'deleted-characters.json')));
    const before = inspect(path.join(dir, 'before'), request);
    const after = inspect(path.join(dir, 'after'), request);
    check(before.time < after.time &&
          request.done.every(at => before.time <= at && at <= after.time));
    const matches = (snapshot, key) => snapshot.counts.active[key] + snapshot.counts.retired[key];
    const remains = matches(after, 'ledgerMatches') || matches(after, 'copyMatches') || after.counts.dropped.copyMatches;
    const covered = removed(request, before, after) && advanced(before, after);
    return { code: remains ? 2 : covered ? 0 : 3, before: before.counts, after: after.counts };
  } catch {
    return { code: 1 };
  }
}

module.exports = { verify };
if (require.main === module) {
  const report = process.argv.length === 3 ? verify(process.argv[2]) : { code: 1 };
  process.stdout.write(JSON.stringify(report) + '\n');
  process.exitCode = report.code;
}
