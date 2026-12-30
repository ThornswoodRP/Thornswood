'use strict';
// node tests/test-5042-merchant-evidence.js
// Synthetic forms and private ledgers in one empty directory. No server,
// network, subprocess or real save is used, even for the pending credit.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const crypto = require('node:crypto');
const { formIdOf } = require('../game/form-id');
const commissions = require('../game/merchant-commission-state');
const { createSettlement } = require('../game/merchant-settlement');
const roster = require('../game/data/merchant-roster.json');
const { verify } = require('../scripts/ops/Check-MerchantRelease');

const active = roster.merchants[0].reference;
const retired = roster.history.find(([ref]) => !roster.merchants.some(m => m.reference === ref))[0];
const base = ref => new Map(roster.history).get(ref);
const customer = { desc: 'bcdef1', profileId: 203456789 };
const other = { desc: 'abcdf2', profileId: 212345671 };
const actor = formIdOf(customer.desc);
const request = { profiles: [], actors: [actor] };
const stamp = Date.parse('2026-12-01T01:30:00.000Z');
const sum = bytes => crypto.createHash('sha256').update(bytes).digest('hex');
const copy = value => JSON.parse(JSON.stringify(value));
const nameOf = ref => ref.replace(':', '_') + '.json';
const write = (name, value) => fs.writeFileSync(name, JSON.stringify(value));
const supply = human => JSON.stringify([formIdOf(human.desc), human.profileId, 'wheat']);
const state = ref => ({
  version: 1, reference: ref, base: base(ref), revision: 6, purse: customer.profileId,
  stock: [{ name: 'Wheat', baseId: '123:Skyrim.esm', count: 1,
    entry: { baseId: '123:Skyrim.esm', count: 1 } }],
});
const person = human => ({
  recType: 1, formDesc: human.desc, profileId: human.profileId, baseDesc: '7:Skyrim.esm',
  isDeleted: false, isDisabled: true, dynamicFields: {},
});
const deleted = human => ({ ...person(human), isDeleted: true, isDisabled: false, profileId: -1 });

// As in test-2652, finish another customer's commission while our old
// cooldown expires. Pause acknowledgements after the debit, then the
// credit, so the real settlement supplies both snapshots and receipts.
function transaction() {
  const ref = retired, worker = formIdOf(other.desc), job = 'q-iron';
  const now = stamp - 3600000, start = now - commissions.WAIT - 3;
  const terms = { hash: 'a'.repeat(64), item: { baseId: 4096, name: 'Iron Ore' }, count: 1, unit: 3 };
  const work = commissions.reserve(undefined, other, job, terms, start);
  const old = commissions.reserve(work.next, customer, job, terms, start + 1);
  const book = commissions.finish(old.next, customer, job, old.token, start + 2).next;
  const next = commissions.finish(book, other, job, work.token, now).next;
  let current = { ...state(ref), stock: [], commissions: book };
  let pack = { entries: [{ baseId: 4096, count: 1 }] }, receipt = 'null', saved = 'null';
  const purses = {
    read: () => copy(current),
    compareAndCommit(id, revision, replacement) {
      assert.equal(id, 1);
      assert.equal(revision, current.revision);
      current = { ...copy(replacement), revision: revision + 1 };
      return copy(current);
    },
    pendingRecords: () => current.pending ? [{ merchantId: 1, reference: ref, state: copy(current) }] : [],
  };
  const transfer = {
    available: () => true, validate: () => true, resolve: () => worker, identity: () => other,
    inventory: () => pack, receipt: () => receipt, saved: () => saved,
    cas(id, expected, prior, replacement, sequence, profile) {
      assert.equal(id, worker);
      assert.equal(profile, other.profileId);
      assert.equal(prior, receipt);
      assert.deepEqual(pack, expected);
      pack = replacement;
      receipt = JSON.stringify({ actor: other.desc, profile, sequence });
      return true;
    },
  };
  const trades = createSettlement({ purses, transfer, world: 'main:private-fixture', now: () => now });
  try {
    const offer = trades.begin({ merchantId: 1, humanId: worker, profileId: other.profileId, kind: 'commission',
      previous: purses.read(), expected: pack, debit: { entries: [] }, credit: [{ baseId: 15, count: 3 }],
      next: { purse: current.purse, stock: [{ baseId: 4096, count: 1, name: 'Iron Ore' }],
        supply: {}, commissions: next } });
    assert.ok(offer.accepted);
    const debit = purses.read();
    assert.equal(debit.pending.phase, 'debit');
    saved = receipt;
    trades.tick();
    const credit = purses.read();
    assert.equal(credit.pending.phase, 'credit');
    const key = commissions.key(customer, job);
    assert.ok(credit.pending.previous.commissions.cool[key] && !credit.commissions.cool[key]);
    saved = receipt;
    trades.tick();
    const settled = purses.read();
    assert.equal(settled.pending, null);
    return { debit, credit, settled };
  } finally {
    trades.shutdown();
  }
}
const { debit, credit, settled } = transaction();
// A placed form with the same local ID belongs to a different customer.
const placed = { desc: customer.desc + ':Skyrim.esm', profileId: other.profileId };
const key = commissions.key(placed, 'q-other');
const trade = { ...state(active), supply: { [supply(customer)]: 100 },
  commissions: { ...commissions.empty(), v: 2, cool: { [key]: [900, 6] } } };
const before = { [active]: trade, [retired]: credit };
const after = { [active]: { ...trade, revision: trade.revision + 1, supply: {} }, [retired]: settled };

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'merchant-evidence-5042-'));
const list = path.join(root, 'deleted-characters.json');
const file = (side, name) => path.join(root, side, name);
const formFile = (side, ref) => file(side, 'changeForms/' + nameOf(ref));
function snapshot(side, ledger, copies = ledger, options = {}) {
  const priv = file(side, 'private'), forms = file(side, 'changeForms');
  fs.mkdirSync(priv, { recursive: true });
  fs.mkdirSync(forms, { recursive: true });
  for (const name of fs.readdirSync(forms)) fs.unlinkSync(path.join(forms, name));
  const entries = Object.fromEntries(roster.history.map(([ref]) => [ref, ledger[ref] || null]));
  const sha256 = sum(JSON.stringify([2, entries]));
  write(path.join(priv, 'merchant-ledger.json'), { version: 2, entries, sha256 });
  fs.writeFileSync(path.join(priv, 'merchant-ledger.initialized'), '1');
  const people = options.people ?? [side === 'before' ? person(customer) : deleted(customer), person(other)];
  const traders = [active, retired].map(ref => ({
    recType: 1, formDesc: ref, baseDesc: base(ref), isDisabled: ref === retired, isDeleted: false,
    profileId: -1, dynamicFields: { thornswoodMerchant: copies[ref] }, ...options.trader?.[ref],
  }));
  const manifest = { db: 'thornswood-live', count: 0, forms: {},
    exported: new Date(stamp + (side === 'before' ? -1800000 : 1800000)).toISOString(), ...options.manifest };
  for (const form of [...traders, ...people]) {
    const name = nameOf(form.formDesc);
    const bytes = JSON.stringify(form);
    fs.writeFileSync(path.join(forms, name), bytes);
    manifest.forms[name] = sum(bytes);
    manifest.count++;
  }
  write(file(side, 'export.json'), manifest);
}
let passed = 0;
function result(code, what) {
  const answer = verify(root);
  assert.equal(answer.code, code, what);
  if (code === 1) assert.deepEqual(answer, { code: 1 });
  const text = JSON.stringify(answer);
  for (const secret of [customer.desc, String(customer.profileId), String(actor), other.desc,
    String(other.profileId), active, retired, 'private-fixture', 'q-iron', 'wheat', 'changeForms',
    'secret', 'Skyrim.esm', 'JKs Skyrim.esp', 'thornswood-live', root]) {
    assert.ok(!text.includes(secret), 'report includes private data');
  }
  passed++;
  return answer;
}
try {
  write(list, request);
  snapshot('before', before);
  snapshot('after', after);
  const report = result(0, 'released in both stores including a disabled retired trader');
  for (const kind of ['active', 'retired']) {
    assert.deepEqual(report.before[kind], { entries: 1, copies: 1, ledgerMatches: 1, copyMatches: 1 });
    assert.deepEqual(report.after[kind], { entries: 1, copies: 1, ledgerMatches: 0, copyMatches: 0 });
  }
  assert.deepEqual(verify(root), report, 'repeat reads leave the snapshots intact');
  // Mongo exports also contain placed traders the current server skips.
  // These rows can still name a customer, but have no current ledger entry.
  const oldRef = 'e24:JKs Skyrim.esp', oldBase = '2453c:JKs Skyrim.esp';
  const oldState = { ...state(oldRef), base: oldBase, supply: { [supply(other)]: 60 } };
  const oldCopy = (saved = oldState, fields = {}) => ({
    recType: 1, formDesc: oldRef, baseDesc: oldBase, isDisabled: true, isDeleted: false,
    profileId: -1, dynamicFields: { thornswoodMerchant: saved }, ...fields,
  });
  const oldBefore = (saved, ledger = before) => snapshot('before', ledger, ledger,
    { people: [person(customer), person(other), oldCopy(saved)] });
  const oldAfter = (saved, fields) => snapshot('after', after, after,
    { people: [deleted(customer), person(other), oldCopy(saved, fields)] });
  const staleOwner = { ...oldState, supply: { [supply(customer)]: 60 } };
  oldBefore(staleOwner);
  oldAfter(staleOwner);
  const retained = result(2, 'dropped trader still names a deleted customer');
  assert.equal(retained.after.dropped.copyMatches, 1);
  assert.equal(retained.after.retired.copyMatches, 0);
  const waiting = { ...credit, reference: oldRef, base: oldBase,
    pending: { ...credit.pending, reference: oldRef, base: oldBase } };
  oldBefore(waiting);
  oldAfter(waiting);
  result(2, 'a previous commission in a dropped trader copy still names the customer');
  oldBefore(staleOwner);
  oldAfter(staleOwner);
  write(list, { profiles: [customer.profileId] });
  result(2, 'a dropped copy also counts for profile deletion');
  write(list, request);
  oldBefore();
  oldAfter();
  const clean = result(0, 'an unchanged unrelated copy of a dropped trader is accounted for');
  assert.deepEqual(clean.before.dropped, { copies: 1, copyMatches: 0 });
  assert.deepEqual(clean.after.dropped, clean.before.dropped);
  snapshot('after', after);
  result(3, 'a dropped copy cannot disappear between exports');
  oldAfter({ ...oldState, purse: 0 });
  result(3, 'the release cannot explain a changed discontinued balance');
  snapshot('before', before);
  oldAfter();
  result(3, 'a dropped trader cannot appear during the release');
  oldBefore(staleOwner, after);
  result(3, 'a dropped copy cannot stand in for a positive ledger pair');
  oldBefore(staleOwner);
  result(3, 'a changed dropped copy has no corresponding cleared ledger');
  for (const [saved, fields] of [
    [oldState, { baseDesc: base(active) }],
    [{ ...oldState, base: base(active) }, { baseDesc: base(active) }],
    [{ ...oldState, reference: 'e25:JKs Skyrim.esp' }, { formDesc: 'e25:JKs Skyrim.esp' }],
    [oldState, { profileId: customer.profileId }],
    [{ ...oldState, revision: -1 }, {}],
  ]) {
    oldAfter(saved, fields);
    result(1, 'unknown, mismatched or malformed discontinued trader');
  }
  snapshot('before', before);
  snapshot('after', after);
  const currentFile = file('before', 'private/merchant-ledger.json');
  const oldLedger = JSON.parse(fs.readFileSync(currentFile, 'utf8'));
  oldLedger.entries[oldRef] = oldState;
  oldLedger.sha256 = sum(JSON.stringify([oldLedger.version, oldLedger.entries]));
  write(currentFile, oldLedger);
  result(1, 'a matching checksum cannot make a dropped trader part of the current ledger');
  const archived = require('../scripts/ops/merchant-copies-revision-7.json');
  assert.equal(archived.length, 97);
  for (const [reference, npc] of archived) {
    assert.equal(base(reference), undefined);
    assert.equal(reference.split(':')[1], npc.split(':')[1]);
  }
  const allOld = archived.map(([reference, base]) =>
    oldCopy({ ...oldState, reference, base }, { formDesc: reference, baseDesc: base }));
  snapshot('before', before, before, { people: [person(customer), person(other), ...allOld] });
  snapshot('after', after, after, { people: [deleted(customer), person(other), ...allOld] });
  assert.equal(result(0, 'all 97 earlier copies have distinct identities outside the ledger').after.dropped.copies, 97);
  snapshot('before', before);
  snapshot('after', after);
  // A replacement at the same path just after read must make the pair
  // unusable. Simulate the directory entry since Windows can deny a
  // rename while the original is open, depending on the filesystem.
  const readFile = fs.readFileSync, lstat = fs.lstatSync;
  const replacement = path.join(root, 'copy-of-list.json');
  write(replacement, request);
  let read = false;
  try {
    fs.readFileSync = function (fd, ...args) {
      const bytes = readFile.call(this, fd, ...args);
      if (typeof fd === 'number') read = true;
      return bytes;
    };
    fs.lstatSync = (name, opts) => lstat(read && name === list ? replacement : name, opts);
    result(1, 'request replaced during read');
    assert.ok(read);
  } finally {
    fs.readFileSync = readFile;
    fs.lstatSync = lstat;
  }
  snapshot('after', after, { ...after, [retired]: credit });
  assert.equal(result(2, 'only the previous book still names the customer').after.retired.copyMatches, 1);
  snapshot('after', { ...after, [retired]: debit }, after);
  assert.equal(result(2, 'customer in durable debit').after.retired.ledgerMatches, 1);
  snapshot('after', after, { ...after, [retired]: before[retired] });
  write(list, { profiles: [other.profileId] });
  assert.equal(result(2, 'waiting customer').after.retired.copyMatches, 1);
  const held = copy(after);
  const order = commissions.reserve(undefined, customer, 'q-iron',
    { hash: 'a'.repeat(64), item: { baseId: 4096, name: 'Iron Ore' }, unit: 3, count: 1 }, 100);
  assert.ok(order.ok);
  held[active].commissions = order.next;
  held[active].commissions.held[commissions.key(customer, 'q-iron')].item.baseId = '1000:Skyrim.esm';
  write(list, { profiles: [customer.profileId] });
  snapshot('after', after, held);
  assert.equal(result(2, 'packed item in held commission').after.active.copyMatches, 1);
  snapshot('after', after);
  result(0, 'whole profile');
  const sibling = { desc: 'acd021', profileId: customer.profileId };
  snapshot('before', before, before, { people: [person(customer), person(other), person(sibling)] });
  snapshot('after', after, after, { people: [person(other), person(sibling)] });
  result(3, 'a sibling remains after a profile deletion');
  snapshot('after', after, after, { people: [person(other)] });
  result(0, 'profile removal with an absent sibling who never traded');
  write(list, { profiles: [], actors: [actor, formIdOf(sibling.desc)] });
  result(3, 'an actor named explicitly has no positive match');
  const both = copy(before);
  both[active].supply[supply(sibling)] = 200;
  snapshot('before', both, both, { people: [person(customer), person(other), person(sibling)] });
  result(0, 'both requested actors are proven');
  snapshot('after', after, after, { people: [person(other), person(sibling)] });
  result(3, 'only one requested actor was removed');
  write(list, request);
  result(0, 'an actor-only request leaves a sibling untouched');

  snapshot('before', before);
  for (const [row, why] of [
    [person(customer), 'disabled character is still present'],
    [{ ...person(customer), profileId: other.profileId }, 'reused actor ID'],
    [{ ...deleted(customer), isDeleted: false }, 'ID now belongs to an NPC'],
    [{ ...deleted(customer), profileId: customer.profileId }, 'profile retained on a tombstone'],
    [{ ...deleted(customer), baseDesc: '8:Skyrim.esm' }, 'different tombstone'],
    [{ ...deleted(customer), dynamicFields: { secret: true } }, 'properties retained on a tombstone'],
  ]) {
    snapshot('after', after, after, { people: [row, person(other)] });
    result(3, why);
  }
  snapshot('after', after, after, { people: [] });
  result(3, 'unrelated characters also disappeared');
  snapshot('after', after, after, { people: [person(other)] });
  result(0, 'character record gone entirely');
  snapshot('before', before, before, { people: [person(other)] });
  result(3, 'no customer record before the deletion');
  snapshot('before', before, before, { people: [{ ...person(customer), profileId: 2222 }, person(other)] });
  result(3, 'wrong profile for the same actor');
  const mixed = copy(before);
  mixed[active].supply[supply({ ...customer, profileId: 2222 })] = 300;
  snapshot('before', mixed);
  result(3, 'a second stale owner cannot share an actor');
  snapshot('before', after);
  result(3, 'nothing of theirs is insufficient evidence');
  snapshot('before', before, after);
  result(3, 'no saved trader copy matched');
  const otherTrader = { ...after, [retired]: credit };
  snapshot('before', { ...before, [retired]: settled }, otherTrader);
  result(3, 'different traders cannot supply the two halves of a match');

  snapshot('before', before);
  snapshot('after', after);
  write(list, { ...request, done: { saves: stamp } });
  result(0, 'actor-only request from Release-List.ps1');
  for (const done of [{ saves: 'secret' }, { merchants: stamp }, { saves: 1 }, { saves: stamp + 2000000 }]) {
    write(list, { ...request, done });
    result(1, 'stale, processed or unreadable request');
  }
  write(list, request);
  for (const flags of [{ profileId: customer.profileId }, { recType: 0 }, { isDeleted: true },
    { isDisabled: 0 }, { profileId: undefined }]) {
    snapshot('before', before, before, { trader: { [retired]: flags } });
    result(1, 'trader is not a saved NPC actor');
  }
  snapshot('before', before, before, { people: [{ ...person(customer), recType: 0 }, person(other)] });
  result(1, 'customer is not an actor');
  snapshot('before', before);
  snapshot('after', after, { [active]: after[active] });
  result(3, 'trader copy missing');
  const stale = copy(after);
  stale[active].revision = trade.revision;
  snapshot('after', stale);
  result(3, 'new export of stale ledger');
  stale[active].revision--;
  snapshot('after', stale);
  result(3, 'restored older ledger');
  snapshot('after', after, stale);
  result(3, 'old mirror without a matching balance revision');
  const untouched = { ...before, [retired]: settled };
  snapshot('before', untouched);
  const changed = copy(after);
  changed[retired].purse--;
  snapshot('after', changed);
  result(3, 'same revision changed on an untouched trader');
  snapshot('before', before);
  for (const mutation of [
    row => row.purse++, row => row.stock.pop(), row => row.stock[0].name = 'secret',
  ]) {
    const lost = copy(after);
    mutation(lost[active]);
    snapshot('after', lost);
    result(3, 'purse and stock must survive release');
  }
  const newer = copy(after);
  newer[active].revision += 2;
  const sorted = copy(newer);
  sorted[active] = Object.fromEntries(Object.entries(sorted[active]).reverse());
  snapshot('after', newer, sorted);
  result(0, 'additional revisions and engine key reordering are allowed');
  const earlier = copy(before);
  delete earlier[active].revision;
  const initial = copy(after);
  initial[active].revision = 1;
  snapshot('before', earlier);
  snapshot('after', initial);
  result(0, 'legacy absent revision starts at zero');
  snapshot('before', before);
  for (const mutation of [
    row => row.count = 0, row => row.entry.count++, row => row.baseId = 0,
    row => row.baseId = row.entry.baseId = 15, row => row.baseId = row.entry.baseId = 'f:Skyrim.esm',
    row => row.baseId = row.entry.baseId = 'secret', row => row.entry.baseId = 123,
    row => row.baseId = row.entry.baseId = 'made', row => row.name = '',
  ]) {
    const invalid = copy(after);
    mutation(invalid[active].stock[0]);
    snapshot('after', invalid);
    result(1, 'invalid stock');
  }
  for (const mutation of [
    row => row.pending.debitReceipt = 'secret', row => delete row.pending.previous,
    row => row.pending.next.purse++, row => row.pending.expected = {},
    row => row.pending.previous.commissions.cool[commissions.key(customer, 'q-iron')] = [100, 47],
  ]) {
    const invalid = copy(before);
    mutation(invalid[retired]);
    snapshot('after', after, invalid);
    result(1, 'inconsistent waiting trade');
  }
  snapshot('after', after, after, { manifest: { exported: '2026-11-30T02:00:00.000Z' } });
  result(1, 'reversed exports');
  snapshot('after', after, after, { manifest: { exported: '2026' } });
  result(1, 'not a world export timestamp');
  const rehearsal = { manifest: { db: 'thornswood-rehearsal' } };
  snapshot('before', before, before, rehearsal);
  snapshot('after', after, after, rehearsal);
  result(1, 'a pair of clones outside Main');
  snapshot('before', before);
  snapshot('after', after);
  fs.appendFileSync(formFile('after', active), ' ');
  result(1, 'hash mismatch');
  snapshot('after', after);
  fs.unlinkSync(formFile('after', retired));
  result(1, 'deleted export member');
  snapshot('after', after);
  fs.unlinkSync(file('after', 'private/merchant-ledger.initialized'));
  result(1, 'missing marker');
  snapshot('after', after);
  const ledger = file('after', 'private/merchant-ledger.json');
  const tampered = JSON.parse(fs.readFileSync(ledger, 'utf8'));
  tampered.entries[active].purse++;
  write(ledger, tampered);
  result(1, 'ledger checksum mismatch');
  const broken = copy(after);
  broken[active].supply = { secret: 9 };
  snapshot('after', broken);
  result(1, 'malformed supply');
  snapshot('after', after);
  const linked = file('after', 'private/merchant-ledger.initialized');
  fs.unlinkSync(linked);
  fs.linkSync(file('before', 'private/merchant-ledger.initialized'), linked);
  result(1, 'shared snapshot file');
  fs.unlinkSync(linked);
  snapshot('after', after);
  write(list, { profiles: [], actors: [1] });
  result(1, 'local actor number');
  write(list, { profiles: [] });
  result(1, 'empty request');
  fs.writeFileSync(list, 'secret');
  result(1, 'sensitive parse failure');
} finally {
  fs.rmSync(root, { recursive: true, force: true });
}
console.log(passed + ' passed, 0 failed');
