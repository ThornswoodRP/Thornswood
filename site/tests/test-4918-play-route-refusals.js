// test-4918-play-route-refusals.js
//
//     node site/tests/test-4918-play-route-refusals.js
//
// Nine refusals in the launcher's play routes that no site test held (#4918):
//
//   /api/play/owns   no ticket, a profile that is not a number above 0, a
//                    Discord lookup that failed (503, not a no), a banned
//                    account, and the yes for a character nobody holds
//   /api/play/who    a banned account: 403 and ok false
//   /api/play/roster a PK that still holds is not on the revived list
//   /api/play/join   the dev build refused to an account without its roles
//
// Each is checked beside the answer it must not be confused with (an account
// that may play, a PK an admin undid, an account with the dev build), so a
// check cannot pass by every request getting the same answer.
//
// The routes and the helpers they call are lifted out of the site's program
// by text and run with stand-ins for Discord, linked.json and pk.json, the
// way test-join-pass-site.js runs /api/play/pass. SITE points it at another
// copy's server.js, which is how each refusal was shown to be held: remove
// one from a copy and this fails. Read only: nothing here touches a real
// file.
const path = require('path');
const siteFiles = require('../../tests/site-files');
const SRC = process.env.SITE || path.join(__dirname, '..', 'server.js');
const src = siteFiles.source(SRC);

let pass = 0, fail = 0;
function yes(what, cond, got) {
  if (cond) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what + (got === undefined ? '' : '\n      got ' + JSON.stringify(got))); }
}

function braceEnd(at) {
  const b = src.indexOf('{', at);
  let d = 0;
  for (let i = b; i < src.length; i++) {
    if (src[i] === '{') d++;
    else if (src[i] === '}') { d--; if (d === 0) return i + 1; }
  }
  return -1;
}
function grab(head) {
  const at = src.indexOf(head);
  if (at < 0) return '';
  const end = braceEnd(at);
  return end > at ? src.slice(at, end) : '';
}
function line(head) {
  const at = src.indexOf(head);
  return at < 0 ? '' : src.slice(at, src.indexOf('\n', at));
}

const HELPERS = [
  line('const PLAY_ANSWER_MS'), line('const PLAY_BODY_MS'),
  grab('class BodyFailed'), grab('function passBodyFailure('), grab('function within('),
  grab('function standingLate('), grab('function discordUnasked('),
  grab('async function hasLeft('), grab('async function departed('),
  grab('function notAcceptedYet('), grab('function accountBanned('), grab('function banUntilText('), grab('function pkActive('),
];
const ROUTES = {
  owns: grab("  if (p === '/api/play/owns' && req.method === 'POST') {"),
  who: grab("  if (p === '/api/play/who' && req.method === 'POST') {"),
  roster: grab("  if (p === '/api/play/roster' && req.method === 'POST') {"),
  join: grab("  if (p === '/api/play/join' && req.method === 'POST') {"),
};
yes('the helpers the routes call are where this expects them', HELPERS.every((h) => h.length > 10));
yes('the four routes are in the site\'s program', Object.keys(ROUTES).every((k) => ROUTES[k].length > 100));
if (!HELPERS.every((h) => h.length > 10) || !Object.keys(ROUTES).every((k) => ROUTES[k].length > 100)) {
  console.log('\n' + pass + ' passed, ' + fail + ' failed');
  process.exitCode = 1;
  return;
}

const AsyncFunction = Object.getPrototypeOf(async function () { }).constructor;
function clone(o) { return JSON.parse(JSON.stringify(o)); }

/* One request to one route. o.body is what the launcher sends, o.standing
   what Discord says of each account over an account that may play, o.linked
   and o.pk the two files. What came back, or what the route did instead:
   fell through without answering, or threw. */
async function ask(route, o) {
  const look = async (d) => Object.assign({ id: String(d), name: 'n', inGuild: true, banned: false, play: true,
                                            dev: false, devBuild: false, admin: false, staffRole: false,
                                            roles: ['Playtester'] }, (o.standing && o.standing[String(d)]) || {});
  const env = {
    p: '/api/play/' + route, req: { method: 'POST' }, res: {},
    bodyObject: async () => clone(o.body),
    readTicket: (s) => (s ? { d: String(s), n: 'name-' + s } : null),
    standing: look, standingCached: look,
    standCache: new Map(),
    discordGet: async () => ({ ok: false, status: 404, code: 10007, body: null, why: 'not found' }),
    cfg: { admins: [], access: { devBuild: ['Owner', 'Dev'] }, discord: { botToken: 'x', guildId: 'g', invite: '' } },
    andList: (a) => (a || []).join(' and '),
    jsonFile: (f, fallback) => {
      if (f === 'linked.json') return clone(o.linked || {});
      if (f === 'pk.json') return clone(o.pk || {});
      if (f === 'roster.json') return clone(o.roster || { who: {} });
      return fallback;
    },
    LINKED: 'linked.json', PK: 'pk.json', ROSTER: 'roster.json', ROSTER_HELD_FRESH_MS: 60000,
    chars: { serverKey: (c) => (String(c || '') === 'dev' ? 'dev' : 'main') },
    characterBar: () => null,
    console: { log: () => { }, error: () => { } },
    sendJson: null,
  };
  let sent = null;
  env.sendJson = (r, c, obj) => { sent = { code: c, obj: obj }; return sent; };
  const names = Object.keys(env);
  const fn = new AsyncFunction(names.join(','), HELPERS.join('\n') + '\n' + ROUTES[route] + '\nreturn "fell through";');
  try {
    const r = await fn.apply(null, names.map((n) => env[n]));
    return sent || { code: 0, obj: { fell: r } };
  } catch (e) {
    return sent || { code: 0, obj: { threw: String(e && e.message || e) } };
  }
}
const said = (r, code, ok, why) => r.code === code && r.obj.ok === ok && (why === undefined || r.obj.why === why);

(async () => {
  // ------------------------------------------------------------ /api/play/owns
  console.log('\n/api/play/owns:');
  const linked = { 111: { profiles: [700] }, 222: { profiles: [800] } };
  let r = await ask('owns', { body: { ticket: '111', profileId: 700 }, linked });
  yes('an account that may play owns its own character', said(r, 200, true, 'theirs'), r);
  r = await ask('owns', { body: { profileId: 700 }, linked });
  yes('with no ticket: no, why ticket', said(r, 200, false, 'ticket'), r);
  r = await ask('owns', { body: { ticket: '111', profileId: 0 }, linked });
  yes('a profile of 0: no, why profile', said(r, 200, false, 'profile'), r);
  r = await ask('owns', { body: { ticket: '111', profileId: 'seven' }, linked });
  yes('a profile that is not a number: no, why profile', said(r, 200, false, 'profile'), r);
  r = await ask('owns', { body: { ticket: '111', profileId: 700 }, linked,
                          standing: { 111: { play: false, inGuild: false, lookupFailed: 'Discord answered 429' } } });
  yes('a Discord lookup that failed: 503, not a no', r.code === 503 && r.obj.ok === false && r.obj.why === 'could not ask Discord', r);
  r = await ask('owns', { body: { ticket: '111', profileId: 700 }, linked, standing: { 111: { banned: true } } });
  yes('a banned account owns nothing, its own character included', said(r, 200, false, 'role'), r);
  r = await ask('owns', { body: { ticket: '111', profileId: 900 }, linked });
  yes('a character nobody holds: yes, why unclaimed', said(r, 200, true, 'unclaimed'), r);
  r = await ask('owns', { body: { ticket: '111', profileId: 800 }, linked });
  yes('one somebody else holds: no', said(r, 200, false, 'somebody else'), r);

  // ------------------------------------------------------------- /api/play/who
  console.log('\n/api/play/who:');
  r = await ask('who', { body: { ticket: '111' } });
  yes('an account that may play: 200 and ok', r.code === 200 && r.obj.ok === true, r);
  r = await ask('who', { body: { ticket: '111' }, standing: { 111: { banned: true } } });
  yes('a banned account with the play role: 403', r.code === 403, r);
  yes('  and ok is false', r.obj.ok === false && r.obj.banned === true, r);
  const until = 1893456000000;
  r = await ask('who', { body: { ticket: '111', id: '222' }, standing: { 111: { banned: true, byFile: true, reason: 'own reason', until }, 222: { banned: true, byFile: true, reason: 'other reason' } } });
  yes('a file-backed ban tells only the ticket holder their reason and end', r.obj.reason === 'own reason' && r.obj.until === until && /2030-01-01 00:00 UTC/.test(r.obj.message) && !r.obj.message.includes('other reason'), r);
  r = await ask('who', { body: { ticket: '111' }, standing: { 111: { banned: true, byFile: true, reason: 'permanent reason', until: 0 } } });
  yes('a permanent ban says so and has a zero end', r.obj.until === 0 && /for good/.test(r.obj.message), r);
  r = await ask('who', { body: { ticket: '111' }, standing: { 111: { banned: true, byFile: true, bansBroken: true, reason: 'broken', until: 0 } } });
  yes('a broken list remains refused without presenting a personal ban', r.code === 403 && /cannot be read/.test(r.obj.message) && !Object.hasOwn(r.obj, 'until') && !Object.hasOwn(r.obj, 'reason'), r);
  r = await ask('who', { body: { ticket: '111' }, standing: { 111: { banned: true } } });
  yes('a Discord role ban does not invent dates or reasons', r.code === 403 && !Object.hasOwn(r.obj,'until') && !Object.hasOwn(r.obj,'reason') && /banned/.test(r.obj.message), r);

  // ---------------------------------------------------------- /api/play/roster
  console.log('\n/api/play/roster:');
  r = await ask('roster', { body: { ticket: '111' }, linked: { 111: { profiles: [700, 701, 702] } },
                            pk: { 700: { at: 1, by: 'staff' }, 701: { at: 1, by: 'staff', undone: 2 } } });
  const revived = (r.obj && r.obj.revived) || null;
  yes('a PK an admin undid is on the revived list', !!revived && revived.indexOf(701) >= 0, r);
  yes('a PK that still holds is not', !!revived && revived.indexOf(700) < 0, r);
  yes('nor a character with no PK', !!revived && revived.indexOf(702) < 0, r);
  const privateBook = {books:{main:{700:{name:'Mine',preview:'own-main'},800:{name:'Other',preview:'other-main'}},dev:{700:{name:'Mine',preview:'own-dev'}}}};
  r = await ask('roster', {body:{ticket:'111',channel:'main'},linked,roster:privateBook});
  yes('the preview is returned only for the account’s character and requested realm',r.obj.rows['700'].preview==='own-main' && !r.obj.rows['800'],r);
  r = await ask('roster', {body:{ticket:'111',channel:'dev'},linked,roster:privateBook});
  yes('a different realm cannot return the Main preview',!r.obj.rows || !Object.values(r.obj.rows).some(row=>row.preview==='own-main'),r);

  // ------------------------------------------------------------ /api/play/join
  console.log('\n/api/play/join:');
  r = await ask('join', { body: { ticket: '111', profileId: 700, channel: 'dev' }, linked });
  yes('the dev build without its roles: 403, why dev', said(r, 403, false, 'dev') && r.obj.dev === false, r);
  yes('  and it names the roles that have it', /Owner and Dev/.test(String(r.obj.message || '')), r);
  r = await ask('join', { body: { ticket: '111', profileId: 700, channel: 'dev' }, linked, standing: { 111: { devBuild: true } } });
  yes('an account with the dev build is not refused it', r.obj.why !== 'dev', r);
  r = await ask('join', { body: { ticket: '111', profileId: 700, channel: 'main' }, linked });
  yes('nor is the same account on the main build', r.obj.why !== 'dev', r);

  console.log('\n' + pass + ' passed, ' + fail + ' failed');
  process.exitCode = fail ? 1 : 0;
})();
