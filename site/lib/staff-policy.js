'use strict';

const fs = require('fs');
const path = require('path');
const { DATA } = require('./base');
const { cfg } = require('./config');
const { putJson } = require('./store');
const { staffRoleCatalog } = require('./members');

const PERMISSIONS = ['online', 'movement', 'visibility', 'kick', 'ban', 'items', 'claims',
  'progression', 'reports', 'record', 'trade', 'rules', 'world', 'quests', 'health'];
// Each permission's own tier, as the game's staff permissions block has it:
// a saved allowed opens a permission up to this tier and no higher (#11010).
const PERMISSION_TIER = { online: 'staff', movement: 'staff', visibility: 'playtester', kick: 'staff',
  ban: 'staff', items: 'playtester', claims: 'staff', progression: 'staff', reports: 'staff', record: 'staff',
  trade: 'admin', rules: 'staff', world: 'staff', quests: 'staff', health: 'council' };
const TIER_RANK = { member: 0, playtester: 1, staff: 2, admin: 3, council: 4 };
const LIVE_PERMISSION = { look: 'online', teleport: 'movement', freeze: 'movement', unfreeze: 'movement',
  kick: 'kick', warn: 'reports', silence: 'reports', unsilence: 'reports', message: 'reports',
  announce: 'world', give: 'items', heal: 'progression' };
const POLICY_STALE_MS = 30000;
const ROLE_STALE_MS = 6 * 60000;
const state = { main: null, dev: null };

function file(server) { return path.join(DATA, 'staff-role-policy-' + server + '.json'); }
function read(server) {
  if (state[server]) return state[server];
  let policy = null, installed = false;
  try {
    const saved = JSON.parse(fs.readFileSync(file(server), 'utf8'));
    installed = true;
    policy = cleanPolicy(saved.policy, true);
  } catch (e) { installed = e.code !== 'ENOENT'; }
  return state[server] = { installed, policy, at: 0, current: false };
}

function plain(o) { return o && typeof o === 'object' && !Array.isArray(o); }
function cleanPolicy(raw, saved = false) {
  if (!plain(raw) || raw.version !== 1 || !Number.isSafeInteger(raw.revision) || raw.revision < 0 ||
      !Array.isArray(raw.roles) || !plain(raw.overrides) || Object.keys(raw.overrides).length > 100) return null;
  if (raw.roles.some((role) => !plain(role))) return null;
  const roles = saved ? raw.roles.map(({name,tier,council}) => ({name,tier,council})) : staffRoleCatalog(cfg.access);
  const byName = new Map(roles.map((role) => [role.name, role]));
  if (raw.roles.length !== roles.length) return null;
  const seen = new Set();
  for (const role of raw.roles) {
    if (!plain(role) || typeof role.name !== 'string' || !role.name || role.name.length > 100 ||
        !['admin', 'staff', 'member'].includes(role.tier) || typeof role.council !== 'boolean' || seen.has(role.name)) return null;
    const known = byName.get(role.name);
    if (!known || role.tier !== known.tier || role.council !== known.council) return null;
    seen.add(role.name);
  }
  const overrides = Object.create(null);
  for (const [name, row] of Object.entries(raw.overrides).sort(([a],[b])=>a.localeCompare(b))) {
    // Inactive historical role choices stay stored through role removal. They
    // grant nothing unless the exact role is in the current verified catalog.
    if (!/^(?!__proto__$|constructor$|prototype$)[^\u0000-\u001f]{1,100}$/.test(name) || !plain(row)) return null;
    const clean = Object.create(null);
    for (const [key, value] of Object.entries(row).sort(([a],[b])=>a.localeCompare(b))) {
      if (!PERMISSIONS.includes(key) || typeof value !== 'boolean') return null;
      clean[key] = value;
    }
    if (Object.keys(clean).length) overrides[name] = clean;
  }
  return { version: 1, revision: raw.revision, overrides, roles };
}

function receivePolicy(server, payload, now) {
  const row = read(server);
  if (!Object.prototype.hasOwnProperty.call(payload || {}, 'rolePolicy')) {
    if (row.installed) row.current = false;
    return !row.installed;
  }
  const next = cleanPolicy(payload.rolePolicy);
  if (!next || (row.policy && next.revision < row.policy.revision)) {
    row.current = false;
    if (!row.installed) {
      row.installed = true;
      putJson(file(server), { policy: null });
    }
    return false;
  }
  const changed = !row.policy || JSON.stringify(row.policy) !== JSON.stringify(next);
  // A revision names immutable Council overrides. The separately verified role
  // catalog may change when administrators update the configured Discord roles.
  if (row.policy && next.revision === row.policy.revision &&
      JSON.stringify(row.policy.overrides) !== JSON.stringify(next.overrides)) { row.current = false; return false; }
  if (changed && !putJson(file(server), { policy: next })) {
    row.installed = true;
    row.current = false;
    return false;
  }
  row.installed = true;
  row.current = true;
  row.policy = next;
  row.at = now;
  return true;
}

function currentPolicy(server, now) {
  const row = read(server);
  if (!row.current || !row.policy || now - row.at > POLICY_STALE_MS) return null;
  return row.policy;
}

function currentCouncil(server, w, now) {
  const policy = currentPolicy(server, now);
  if (!policy || !w.id || !w.play || w.banned || w.lookupFailed ||
      !Number.isSafeInteger(w.roleCheckedAt) || w.roleCheckedAt <= 0 ||
      w.roleCheckedAt > now || now - w.roleCheckedAt > ROLE_STALE_MS) return false;
  return Array.isArray(w.roles) && policy.roles.some((role) => role.council && w.roles.includes(role.name));
}
function allowed(server, w, permission, now, legacy = 'staff') {
  const row = read(server);
  if (!row.installed) return !w.banned && (w.admin || legacy === 'staff' && w.dev);
  if (!row.current || !row.policy || now - row.at > POLICY_STALE_MS || !w.id || !w.play || w.banned ||
      w.lookupFailed || !Number.isSafeInteger(w.roleCheckedAt) || w.roleCheckedAt <= 0 ||
      w.roleCheckedAt > now || now - w.roleCheckedAt > ROLE_STALE_MS) return false;
  const names = Array.isArray(w.roles) ? w.roles : [];
  return row.policy.roles.some((role) => {
    if (!names.includes(role.name)) return false;
    if (role.council) return true;
    const chosen = row.policy.overrides[role.name]?.[permission];
    if (chosen === false) return false;
    if (chosen === true && TIER_RANK[legacy] <= TIER_RANK[PERMISSION_TIER[permission]]) return true;
    return role.tier === 'admin' || legacy === 'staff' && role.tier === 'staff';
  });
}

function privileges(server, w, now) {
  const out = {};
  for (const permission of PERMISSIONS) out[permission] = allowed(server, w, permission, now);
  return out;
}

function actionAllowed(server, w, act, now) {
  if (!Object.prototype.hasOwnProperty.call(LIVE_PERMISSION, act)) return false;
  return allowed(server, w, LIVE_PERMISSION[act], now, act === 'heal' ? 'admin' : 'staff');
}

function liveActions(server, w, now) {
  return Object.keys(LIVE_PERMISSION).filter((act) => actionAllowed(server,w,act,now));
}

module.exports = { allowed, PERMISSION_TIER, actionAllowed, cleanPolicy, currentPolicy, currentCouncil, LIVE_PERMISSION, liveActions, privileges, receivePolicy };