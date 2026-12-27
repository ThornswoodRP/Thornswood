'use strict';
// Preparation only: JSON values in/out, no files, processes, network, gate or CLI.
// A future reviewed adapter must own backups, stopped-server checks and durable journal transitions.
const { createHash } = require('node:crypto');
const DAY = 86400000;
const fail = () => { throw new Error('Claim reset preparation cannot be verified'); };
const own = (o, k) => Object.hasOwn(o, k);
const record = x => x !== null && typeof x === 'object' && !Array.isArray(x);
const positive = n => typeof n === 'number' && Number.isFinite(n) && n > 0;
const money = n => typeof n === 'number' && Number.isFinite(n) && n >= 0 && (!Number.isInteger(n) || Number.isSafeInteger(n));
const profile = n => Number.isSafeInteger(n) && n > 0;
function json(value) {
  const seen = new Set();
  function check(v, depth) {
    if (depth > 64) fail();
    if (v === null || typeof v === 'string' || typeof v === 'boolean') return;
    if (typeof v === 'number') {
      if (!Number.isFinite(v) || (Number.isInteger(v) && !Number.isSafeInteger(v))) fail();
      return;
    }
    if (typeof v !== 'object' || seen.has(v)) fail();
    const prototype = Object.getPrototypeOf(v);
    if (Array.isArray(v) ? prototype !== Array.prototype : prototype !== Object.prototype && prototype !== null) fail();
    seen.add(v);
    const descriptors = Object.getOwnPropertyDescriptors(v);
    if (Array.isArray(v)) {
      if (Object.keys(descriptors).length !== v.length + 1) fail();
      for (let i = 0; i < v.length; i++) if (!own(descriptors, String(i))) fail();
    }
    for (const key of Reflect.ownKeys(descriptors)) {
      if (Array.isArray(v) && key === 'length') continue;
      const d = descriptors[key];
      if (typeof key !== 'string' || !d.enumerable || !own(d, 'value')) fail();
      check(d.value, depth + 1);
    }
    seen.delete(v);
  }
  check(value, 0);
  return JSON.parse(JSON.stringify(value));
}
function canonical(value) {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return '[' + value.map(canonical).join(',') + ']';
  return '{' + Object.keys(value).sort().map(k => JSON.stringify(k) + ':' + canonical(value[k])).join(',') + '}';
}
const digest = value => createHash('sha256').update(canonical(value)).digest('hex');
const exactKeys = (o, keys) => record(o) && canonical(Object.keys(o).sort()) === canonical(keys.sort());
function requestOf(value) {
  const r = json(value);
  if (!exactKeys(r, ['id','server','source','at','lapseDays']) ||
      typeof r.id !== 'string' || !/^[a-z0-9][a-z0-9-]{0,79}$/.test(r.id) || !['dev','main'].includes(r.server) ||
      typeof r.source !== 'string' || !/^[0-9a-f]{40}$/.test(r.source) ||
      !Number.isSafeInteger(r.at) || r.at <= 0 ||
      typeof r.lapseDays !== 'number' || !Number.isFinite(r.lapseDays) || r.lapseDays < 0 ||
      !Number.isSafeInteger(r.lapseDays * DAY)) fail();
  return r;
}
function documentsOf(value) {
  const s = json(value);
  if (!exactKeys(s, ['property','farm']) || !record(s.property) || !record(s.farm) ||
      !record(s.property.claims) || !record(s.farm.claims)) fail();
  if (own(s.property, 'storage') && !record(s.property.storage)) fail();
  if (own(s.property, 'arrears')) {
    if (!record(s.property.arrears)) fail();
    for (const [building, rows] of Object.entries(s.property.arrears)) {
      if (building === '__proto__' || !Array.isArray(rows)) fail();
      const holders = new Set();
      for (const row of rows) {
        if (!record(row) || !profile(row.by) || !money(row.owed) || row.owed <= 0 ||
            !positive(row.at) || holders.has(row.by) || (own(row, 'name') && typeof row.name !== 'string')) fail();
        holders.add(row.by);
      }
    }
  }
  for (const [building, c] of Object.entries(s.property.claims)) {
    if (!building || building === '__proto__' || !record(c) || !profile(c.by) || !positive(c.at) ||
        (own(c, 'touched') && !positive(c.touched)) || (own(c, 'name') && typeof c.name !== 'string')) fail();
    if (own(c, 'rent')) {
      const r = c.rent;
      if (!record(r) || !money(r.amount) || r.amount <= 0 ||
          (own(r, 'owed') && !money(r.owed)) ||
          (own(r, 'everyDays') && !positive(r.everyDays)) ||
          (own(r, 'since') && !positive(r.since))) fail();
    }
  }
  for (const [key, c] of Object.entries(s.farm.claims)) {
    if (!record(c) || !profile(c.by) || String(c.by) !== key || !positive(c.at) ||
        typeof c.cell !== 'string' || !c.cell ||
        typeof c.x !== 'number' || !Number.isFinite(c.x) || typeof c.y !== 'number' || !Number.isFinite(c.y)) fail();
  }
  return s;
}
function transformed(request, before) {
  const after = json(before);
  let rentClaims = 0;
  for (const [building, claim] of Object.entries(before.property.claims)) {
    if (!claim.rent) continue;
    rentClaims++;
    const rent = claim.rent;
    // Same boundary arithmetic as property.ts countRent/keepOwed. The real-source tests hold this to it.
    const touched = claim.touched || claim.at;
    const end = request.lapseDays > 0 ? Math.min(request.at, touched + request.lapseDays * DAY) : request.at;
    const every = rent.everyDays || 7, since = rent.since || claim.at;
    const periods = Math.max(0, Math.floor((end - since) / (every * DAY)));
    const owed = (rent.owed || 0) + periods * rent.amount;
    if (!money(owed)) fail();
    if (!owed) continue;
    if (!own(after.property, 'arrears')) after.property.arrears = {};
    const arrears = after.property.arrears;
    if (!own(arrears, building)) Object.defineProperty(arrears, building,
      { value: [], enumerable: true, writable: true, configurable: true });
    const row = arrears[building].find(r => r.by === claim.by);
    if (row) {
      row.owed += owed;
      if (claim.name) row.name = claim.name;
      if (!money(row.owed)) fail();
    } else arrears[building].push({ by: claim.by, name: claim.name || 'somebody', owed, at: request.at });
  }
  after.property.claims = {};
  after.farm.claims = {};
  const storage = Object.keys(before.property.storage || {}).length;
  if (own(before.property, 'storage')) after.property.storage = {};
  for (const claim of Object.values(before.property.claims)) {
    for (const [counter, value] of [
      ['deedCut', claim.deed], ['masters', claim.master?.no], ['molds', claim.mold?.no]
    ]) {
      if (Number.isSafeInteger(value) && value > (Number(after.property[counter]) || 0)) {
        after.property[counter] = value;
      }
    }
  }
  return { after, counts: { properties: Object.keys(before.property.claims).length,
    farms: Object.keys(before.farm.claims).length, storage, rentClaims } };
}
function seal(value) {
  const journal = json(value);
  journal.sha256 = digest(journal);
  return journal;
}
function plan(expected, state) {
  const request = requestOf(expected), before = documentsOf(state);
  const { after, counts } = transformed(request, before);
  return seal({ version: 1, kind: 'claim-reset-preparation', phase: 'planned', request, before, after, counts });
}
function verified(value, phase, expected) {
  const journal = json(value);
  if (!exactKeys(journal, ['version','kind','phase','request','before','after','counts','sha256']) ||
      journal.phase !== phase || canonical(requestOf(expected)) !== canonical(journal.request)) fail();
  const rebuilt = plan(journal.request, journal.before);
  delete rebuilt.sha256;
  rebuilt.phase = phase;
  if (canonical(journal) !== canonical(seal(rebuilt))) fail();
  return journal;
}
function transition(value, expected, current, from, to, input, output) {
  const journal = verified(value, from, expected), state = documentsOf(current);
  if (digest(state) !== digest(journal[input])) fail();
  const next = json(journal);
  delete next.sha256;
  next.phase = to;
  return { state: json(journal[output]), journal: seal(next) };
}
function apply(journal, expected, current) {
  return transition(journal, expected, current, 'planned', 'applied', 'before', 'after');
}
function restore(journal, expected, current) {
  return transition(journal, expected, current, 'applied', 'restored', 'after', 'before');
}
module.exports = { plan, apply, restore };
