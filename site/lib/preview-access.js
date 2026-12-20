'use strict';

// A short-lived credential bridge for a dedicated, read-only website copy.
// It carries only a synthetic display role. No production identity or session.
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const ORIGIN = 'https://dev-preview.thornswood.net';
const TICKET_MS = 60000;
const SESSION_MS = 15 * 60000;
const COOKIE = '__Host-tw-preview';

function keyFrom(raw) {
  return typeof raw === 'string' && /^[a-f0-9]{64}$/i.test(raw) ? Buffer.from(raw,'hex') : null;
}
function issuerKey() {
  if(process.env.THORNSWOOD_PREVIEW_SIGNING_KEY) return keyFrom(process.env.THORNSWOOD_PREVIEW_SIGNING_KEY);
  // Deployment grants only the two service task SIDs this file. Reading on
  // request avoids restarting the production site merely to enable preview.
  if(process.platform!=='win32')return null;
  const filename=path.join('C:\\Thornswood-Preview-Secrets','key.txt');
  try {return keyFrom(fs.readFileSync(filename,'utf8').trim());}catch(_){return null;}
}
function sign(key, purpose, data) {
  const body = Buffer.from(JSON.stringify(data)).toString('base64url');
  const sig = crypto.createHmac('sha256',key).update(purpose + '.' + body).digest('base64url');
  return body + '.' + sig;
}
function read(key, purpose, token, now) {
  if (!key || typeof token !== 'string' || token.length > 1000 || !/^[\w-]+\.[\w-]+$/.test(token)) return null;
  const [body,actual] = token.split('.');
  const expected = crypto.createHmac('sha256',key).update(purpose + '.' + body).digest('base64url');
  if (actual.length !== expected.length || !crypto.timingSafeEqual(Buffer.from(actual),Buffer.from(expected))) return null;
  let doc;
  try { doc = JSON.parse(Buffer.from(body,'base64url')); } catch (_) { return null; }
  if (!doc || doc.aud !== ORIGIN || !['admin','staff'].includes(doc.role) ||
      !Number.isSafeInteger(doc.iat) || !Number.isSafeInteger(doc.exp) || doc.iat > now || doc.exp <= now ||
      doc.exp - doc.iat !== (purpose==='ticket' ? TICKET_MS : SESSION_MS) ||
      !/^[a-f0-9]{32}$/.test(doc.nonce || '')) return null;
  return doc;
}
function issue(key, role, now) {
  if (!key || !['admin','staff'].includes(role)) return null;
  return sign(key,'ticket',{aud:ORIGIN,role,iat:now,exp:now+TICKET_MS,nonce:crypto.randomBytes(16).toString('hex')});
}
function gateway(ticketKey, bootAt=Date.now()) {
  const key = keyFrom(ticketKey);
  if (!key) throw new Error('The preview gateway requires a separate 32-byte hex signing key.');
  const sessionKey = crypto.randomBytes(32);
  const consumed = new Map();
  function redeem(token, now=Date.now()) {
    for (const [nonce, exp] of consumed) if (exp <= now) consumed.delete(nonce);
    const doc = read(key,'ticket',token,now);
    if (!doc || doc.iat < bootAt || consumed.has(doc.nonce) || consumed.size >= 10000) return null;
    consumed.set(doc.nonce,doc.exp);
    return sign(sessionKey,'session',{aud:ORIGIN,role:doc.role,iat:now,exp:now+SESSION_MS,nonce:crypto.randomBytes(16).toString('hex')});
  }
  function session(cookie, now=Date.now()) {
    const match = String(cookie||'').match(new RegExp('(?:^|;\\s*)'+COOKIE+'=([^;]+)'));
    const doc = match && read(sessionKey,'session',match[1],now);
    return doc?.role || '';
  }
  return {redeem,session};
}
module.exports = {ORIGIN,COOKIE,SESSION_MS,keyFrom,issuerKey,issue,gateway};
