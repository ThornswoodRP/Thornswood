'use strict';

const fs = require('fs');
const path = require('path');
const { DATA } = require('./base');
const { putJson } = require('./store');
const { reportLine } = require('./limits');

const FILE = path.join(DATA, 'staff-game-announcements.json');
const DAY = 86400000;
const WINDOW = 10 * 60000;
const CAPABILITY_AGE = 30000;
const MAX_ROWS = 500;
const availableAt = { main: 0, dev: 0 };
const terminal = ['sent', 'partial', 'expired', 'cancelled'];
const validId = id => typeof id === 'string' && /^[a-f0-9]{32}$/.test(id);
function validRow(r) {
  return r && validId(r.id) && ['main', 'dev'].includes(r.realm) &&
    typeof r.byId === 'string' && r.byId.length > 0 && Number.isSafeInteger(r.byProfileId) && r.byProfileId > 0 &&
    typeof r.name === 'string' && typeof r.text === 'string' && r.text.length > 0 && r.text.length <= 300 &&
    typeof r.banner === 'boolean' && Number.isSafeInteger(r.when) && Number.isSafeInteger(r.requestedWhen) &&
    Number.isSafeInteger(r.createdAt) && ['queued', 'dispatching', ...terminal].includes(r.state) &&
    Number.isSafeInteger(r.targeted) && r.targeted >= 0 && r.targeted <= 500 &&
    Number.isSafeInteger(r.dispatched) && r.dispatched >= 0 && r.dispatched <= r.targeted;
}
function read() {
  try {
    const rows = JSON.parse(fs.readFileSync(FILE, 'utf8'));
    return Array.isArray(rows) && rows.length <= MAX_ROWS && rows.every(validRow) &&
      new Set(rows.map(r => r.realm + ':' + r.id)).size === rows.length ? rows : null;
  } catch (e) { return e.code === 'ENOENT' ? [] : null; }
}
function sweep(rows, now) { return rows.filter(r => r.when + 30 * DAY > now); }
function current(server, now) { return availableAt[server] > 0 && now - availableAt[server] <= CAPABILITY_AGE; }
function show(row, w, now) {
  const state = row.state === 'queued' && row.when + WINDOW < now ? 'expired' : row.state;
  return { id: row.id, name: row.name, text: row.text, when: row.when, state, banner: row.banner,
    targeted: row.targeted, dispatched: row.dispatched,
    canCancel: state === 'queued' && now < row.when && (row.byId === w.id || w.admin || w.council) };
}
function gameAnnouncement(srv, w, ask, now) {
  const source = read();
  if (!source) return { code: 503, error: 'Game announcement queue unavailable.' };
  const rows = sweep(source, now), act = ask.act;
  const shown = row => show(row, w, now);
  if (act === 'list') return { code: 200, body: { ok: true, rows: rows.filter(r => r.realm === srv).map(shown).sort((a, b) => b.when - a.when).slice(0, 100) } };
  if (!['queue', 'cancel'].includes(act) || !validId(ask.id)) return { code: 400, error: 'Invalid game announcement request.' };
  const prior = rows.find(r => r.realm === srv && r.id === ask.id);
  if (act === 'cancel') {
    if (!prior || !shown(prior).canCancel) return { code: 409, error: 'This announcement cannot be cancelled.' };
    prior.state = 'cancelled';
    return putJson(FILE, rows) ? { code: 200, body: { ok: true, ...shown(prior) } } : { code: 503, error: 'Could not save cancellation.' };
  }
  const text = typeof ask.text === 'string' ? reportLine(ask.text, 300) : '';
  if (!text || ask.text.length > 300 || !Number.isSafeInteger(ask.when) || !Number.isSafeInteger(ask.byProfileId) || typeof ask.banner !== 'boolean') return { code: 400, error: 'Invalid announcement text or time.' };
  if (prior) {
    if (prior.byId !== w.id || prior.text !== text || prior.requestedWhen !== ask.when || prior.banner !== ask.banner) return { code: 409, error: 'Announcement identifier already used.' };
    return { code: 200, body: { ok: true, ...shown(prior) } };
  }
  if (!current(srv, now)) return { code: 503, error: 'Destination game announcement capability is unavailable.' };
  if (ask.when !== 0 && (ask.when < now + 10000 || ask.when > now + 30 * DAY)) return { code: 400, error: 'Schedule ten seconds to thirty days ahead.' };
  if (rows.filter(r => r.realm === srv && r.byId === w.id && r.createdAt > now - 60000).length >= 5) return { code: 429, error: 'Wait before creating more game announcements.' };
  if (rows.length >= MAX_ROWS) return { code: 503, error: 'The announcement queue is full.' };
  const row = { id: ask.id, realm: srv, byId: w.id, byProfileId: ask.byProfileId, name: reportLine(w.name,60), text,
    banner: ask.banner, when: ask.when || now, requestedWhen: ask.when, createdAt: now, state: 'queued', targeted: 0, dispatched: 0 };
  rows.push(row);
  return putJson(FILE, rows) ? { code: 200, body: { ok: true, ...shown(row) } } : { code: 503, error: 'Could not save game announcement.' };
}

// Only the authenticated destination realm's normal live turn can receive or
// acknowledge a request. Its own durable announcement book deduplicates IDs.
function gameTurn(server, capability, receipts, now) {
  availableAt[server] = capability === true ? now : 0;
  if (!capability) return [];
  const source = read();
  if (!source) return [];
  const rows = sweep(source, now), own = rows.filter(r => r.realm === server);
  let changed = rows.length !== source.length;
  for (const receipt of (Array.isArray(receipts) ? receipts : []).slice(0, 100)) {
    const row = receipt && own.find(r => r.id === receipt.id && r.state === 'dispatching');
    if (!row || !['dispatching', 'sent', 'partial', 'expired'].includes(receipt.state) ||
        !Number.isSafeInteger(receipt.targeted) || receipt.targeted < 0 || receipt.targeted > 500 ||
        !Number.isSafeInteger(receipt.dispatched) || receipt.dispatched < row.dispatched || receipt.dispatched > receipt.targeted ||
        receipt.state === 'sent' && receipt.dispatched !== receipt.targeted) continue;
    if (row.state !== receipt.state || row.targeted !== receipt.targeted || row.dispatched !== receipt.dispatched) {
      Object.assign(row, { state: receipt.state, targeted: receipt.targeted, dispatched: receipt.dispatched }); changed = true;
    }
  }
  for (const row of own) {
    if (row.state === 'queued' && row.when + WINDOW < now) { row.state = 'expired'; changed = true; }
    else if (row.state === 'queued' && row.when <= now) { row.state = 'dispatching'; changed = true; }
  }
  if (changed && !putJson(FILE, rows)) return [];
  // Retain uncertain dispatch status and permit a late receipt. The realm will
  // refuse to publish after the normal 10-minute window and confirm expiry.
  return own.filter(r => r.state === 'dispatching').slice(0, 20).map(r => ({ id:r.id, by:r.byProfileId, name:r.name, text:r.text, when:r.when, banner:r.banner }));
}
function sweepGameAnnouncements(now) {
  const rows = read();
  if (!rows) return 0;
  const kept = sweep(rows, now);
  return kept.length !== rows.length && putJson(FILE, kept) ? rows.length - kept.length : 0;
}
module.exports = { gameAnnouncement, gameTurn, current, sweepGameAnnouncements };
