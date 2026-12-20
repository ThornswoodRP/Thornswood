'use strict';

// One explicit Council copy request, delivered only by the authenticated Main
// game heartbeat. Its source decisions and expected Main revision are frozen.
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { DATA } = require('./base');
const { putJson } = require('./store');
const { currentPolicy } = require('./staff-policy');
const { reportLine } = require('./limits');

const FILE = path.join(DATA, 'staff-role-policy-copies.json');
const EXPIRES = 2 * 60000;
const KEEP = 20;
const RECEIPT_MS = 30 * 86400000;
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

function rows() {
  try {
    const value = JSON.parse(fs.readFileSync(FILE, 'utf8'));
    return Array.isArray(value) && value.every((row) => row && typeof row.id === 'string' && typeof row.byId === 'string' && ['waiting','done','failed','expired'].includes(row.state)) ? value : null;
  } catch (e) { return e.code === 'ENOENT' ? [] : null; }
}

function status(row) {
  return { ok: true, id: row.id, state: row.state, mainRevision: row.expectedRevision,
    revision: row.revision, why: row.why || '' };
}

function expire(list, now) {
  for (const row of list) {
    if (row.state === 'waiting' && row.expiresAt <= now) {
      row.state = 'expired';
      row.why = 'The copy expired before Main confirmed it.';
    }
  }
}

function requestCopy(byId, ask, now) {
  const list = rows();
  if (!list) return { code: 503, error: 'The copy journal could not be read.' };
  expire(list, now);
  if (ask.id != null) {
    const row = list.find((entry) => entry.id === ask.id);
    if (!row) return { code: 404, error: 'Copy request unavailable.' };
    return { code: 200, body: status(row) };
  }
  const main = currentPolicy('main', now), dev = currentPolicy('dev', now);
  if (!main || !dev || !same(main.roles, dev.roles)) return { code: 409, error: 'Both realms need a current matching role catalog.' };
  if (!Number.isSafeInteger(ask.revision) || ask.revision !== dev.revision) return { code: 409, error: 'Dev permissions changed. Refresh first.' };
  const waiting = list.find((entry) => entry.state === 'waiting');
  if (waiting) {
    if (waiting.byId === byId && waiting.sourceRevision === dev.revision && waiting.expectedRevision === main.revision) {
      return { code: 200, body: status(waiting) };
    }
    return { code: 409, error: 'Another Council copy is waiting for Main.' };
  }
  const row = { id: crypto.randomBytes(16).toString('hex'), byId, sourceRevision: dev.revision,
    expectedRevision: main.revision, overrides: dev.overrides, before: main.overrides, roles: dev.roles,
    expiresAt: now + EXPIRES, state: 'waiting' };
  list.push(row);
  if (!putJson(FILE, list.slice(-KEEP))) return { code: 503, error: 'The copy request could not be saved.' };
  return { code: 200, body: status(row) };
}

function copyTurn(done, now) {
  const list = rows();
  if (!list) return null;
  const main = currentPolicy('main', now);
  if (!main) return null;
  let changed = false;
  if (done && typeof done.id === 'string') {
    const row = list.find((entry) => entry.id === done.id && ['waiting','expired'].includes(entry.state));
    if (row && done.ok === true) {
      const wantRevision = same(row.before,row.overrides) ? row.expectedRevision : row.expectedRevision + 1;
      // A claim of success only becomes a receipt if the same authenticated
      // heartbeat proves the exact persisted settings and resulting revision.
      if (done.revision === wantRevision && main.revision === wantRevision && same(main.overrides,row.overrides)) {
        row.state = 'done'; row.revision = main.revision; row.why = ''; changed = true;
      }
    } else if (row && done.ok === false) {
      row.state = 'failed'; row.why = reportLine(done.why, 300) || 'Main refused the copy.'; changed = true;
    }
  }
  const waiting = list.find((row) => row.state === 'waiting' && row.expiresAt > now);
  if (waiting && main.revision !== waiting.expectedRevision && !(main.revision === waiting.expectedRevision + 1 && same(main.overrides,waiting.overrides))) {
    waiting.state = 'failed'; waiting.why = 'Main permissions changed before the copy.'; changed = true;
  }
  if (waiting && waiting.state === 'waiting' && !same(waiting.roles, main.roles)) {
    waiting.state = 'failed'; waiting.why = 'Main role catalog changed before delivery.'; changed = true;
  }
  if (list.some((row) => row.state === 'waiting' && row.expiresAt <= now)) {
    expire(list, now); changed = true;
  }
  if (changed && !putJson(FILE, list)) return null;
  if (!waiting || waiting.state !== 'waiting') return null;
  return { id: waiting.id, byId: waiting.byId, sourceRevision: waiting.sourceRevision,
    expectedRevision: waiting.expectedRevision, overrides: waiting.overrides, expiresAt: waiting.expiresAt };
}

function sweepPolicyCopies(now) {
  const list = rows();
  if (!list) return 0;
  const before = JSON.stringify(list);
  expire(list, now);
  const kept = list.filter((row) => row.state === 'waiting' || row.expiresAt + RECEIPT_MS > now);
  if (before !== JSON.stringify(kept) && !putJson(FILE, kept)) return 0;
  return list.length - kept.length;
}
module.exports = { requestCopy, copyTurn, sweepPolicyCopies };
