'use strict';
/*
  test-site-escaping.js

      node .\site\tests\test-site-escaping.js

  The markdown renderer that turns staff text into HTML, and the hub's escaping
  of everybody else's, held to the payloads an attacker would try, and the
  content security policy that backs them up. Found by the escaping pass of 10 October: every place player
  or Discord text reaches HTML in site\server.js, home.js and hub.js goes
  through one of these renderers or an esc(), and nothing in those three files
  failed; this keeps it that way.

    site\server.js makePageRenderer  the public markdown pages (/rules, /join
                                     and the rest), which admins edit.
    site\public\hub.js               has no markdown (#9206): each payload is
                                     put in every field a report, an account, a
                                     session, a picture, a ledger row and a
                                     server log can carry, and the pages are
                                     read back for anything that got through.

  Each payload must come out with no element that runs script: no <script>,
  <iframe>, <object>, <embed>, <svg> or <style> tag, no on...= handler inside
  a tag, and no href or src with a scheme other than http, https or mailto.
  The text itself may still show, escaped.

  Offline: the renderers run in this process against the site's own copy of
  marked (site\public\marked-12.0.2.min.js). No new packages.
*/
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const siteFiles = require('../../tests/site-files');
const hubPage = require('../../tests/fixtures/hub-page');

const ROOT = path.join(__dirname, '..', '..');
const SERVER = siteFiles.source();
const HUB = fs.readFileSync(path.join(ROOT, 'site', 'public', 'hub.js'), 'utf8');
const MARKED_FILE = path.join(ROOT, 'site', 'public', 'marked-12.0.2.min.js');

let pass = 0, fail = 0;
function yes(what, cond) {
  if (cond) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what); }
}

function block(src, startAt) {
  const at = src.indexOf(startAt);
  if (at < 0) throw new Error('not found: ' + startAt);
  const b = src.indexOf('{', at);
  let d = 0;
  for (let i = b; i < src.length; i++) {
    if (src[i] === '{') d++;
    else if (src[i] === '}') { d--; if (d === 0) return src.slice(at, i + 1); }
  }
  throw new Error('unbalanced: ' + startAt);
}

function freshMarked() {
  const ctx = { console };
  ctx.window = ctx; ctx.self = ctx; ctx.globalThis = ctx;
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(MARKED_FILE, 'utf8'), ctx);
  return ctx;
}

const PAYLOADS = [
  '<script>alert(1)</script>',
  '<img src=x onerror=alert(1)>',
  '<svg onload=alert(1)>',
  '<iframe src="javascript:alert(1)"></iframe>',
  '<a href="javascript:alert(1)">x</a>',
  '[click](javascript:alert(1))',
  '[click](JaVaScRiPt:alert(1))',
  '[click](java\tscript:alert(1))',
  '[click](data:text/html;base64,PHNjcmlwdD5hbGVydCgxKTwvc2NyaXB0Pg==)',
  '[click](vbscript:msgbox(1))',
  '![x](javascript:alert(1))',
  '![x" onerror="alert(1)](/a.png)',
  '[x](/a "t\\" onmouseover=\\"alert(1))',
  '[x](https://ok.example/"onmouseover="alert(1))',
  '<style>body{display:none}</style>',
  '<object data=x></object><embed src=x>',
  '<a id="x" onclick="alert(1)"></a>',
  '`<script>alert(1)</script>`',
  '```\n<script>alert(1)</script>\n```',
  '<details open ontoggle=alert(1)>',
  '&lt;script&gt;alert(1)&lt;/script&gt;',
  '[x](&#106;avascript:alert(1))',
  '[x](javascript&#58;alert(1))'
];

function bad(html) {
  const why = [];
  if (/<\s*(script|iframe|object|embed|svg|style|details)\b/i.test(html)) why.push('dangerous tag');
  // Quoted attribute values emptied first: text inside alt="..." is not a handler.
  if (/<[a-z][^>]*\son[a-z]+\s*=/i.test(html.replace(/"[^"]*"/g, '""'))) why.push('event handler');
  const urls = [];
  html.replace(/\s(?:href|src)\s*=\s*"([^"]*)"/gi, (m, u) => { urls.push(u); return m; });
  for (const u of urls) {
    const plain = u.replace(/&#(\d+);/g, (m, n) => String.fromCharCode(+n))
                   .replace(/&#x([0-9a-f]+);/gi, (m, n) => String.fromCharCode(parseInt(n, 16)))
                   .replace(/&colon;/gi, ':').replace(/[\x00-\x20]/g, '');
    const s = /^([^:/?#]*):/.exec(plain);
    if (s && !/^(https?|mailto)$/i.test(s[1])) why.push('scheme ' + s[1]);
  }
  return why;
}

// ---- the server's renderer ---------------------------------------------------
console.log('site\\server.js makePageRenderer:');
const mk = new Function('return (' + block(SERVER, 'function makePageRenderer(lib)') + ')')();
const serverRender = mk(freshMarked().marked);
for (const p of PAYLOADS) {
  const out = serverRender(p);
  const why = bad(out);
  yes(JSON.stringify(p).slice(0, 70) + ' renders inert' + (why.length ? ' (' + why.join(', ') + ': ' + out.trim().slice(0, 120) + ')' : ''), !why.length);
}
yes('a plain https link still renders as a link', /<a href="https:\/\/thornswood\.net\/rules">rules<\/a>/.test(serverRender('[rules](https://thornswood.net/rules)')));
yes('the empty anchor world.md uses still renders', serverRender('<a id="accord"></a>').indexOf('<a id="accord"></a>') >= 0);

// ---- the hub's pages ---------------------------------------------------------
/* What the hub draws for one payload in every field somebody outside staff can
   fill, as the HTML it hands the page. */
async function hubDraws(p) {
  const ID = '333333333333333333', now = Date.now();
  const drawn = [];
  const who = { by: p, at: now, why: p, from: p };
  const data = {
    inbox: [{ id: 'i1', kind: 'report', title: p, about: p, by: p, detail: p, state: 'new', at: now, discordId: ID, targetPlace: { cell: p, pos: [p] },
      nearbyChat: [{ at: now, name: p, profile: 1, kind: p, text: p }], replies: [{ text: p, by: p, at: now, state: p }] }],
    linked: [{ id: ID, name: p, handle: p, roles: [p], profiles: [1, 2, 3], sharesPc: ['4'], first: now, played: now }],
    records: { names: { 1: p, 2: p }, notes: { [ID]: [Object.assign({ text: p }, who)] }, pk: { 2: Object.assign({ account: ID, name: p }, who) },
      bans: { [ID]: Object.assign({ active: true, until: 0 }, who), 'p:1': Object.assign({ active: true, until: 0, name: p }, who), 'p:9': Object.assign({ active: true, until: 0, name: p }, who) } },
    sessions: [{ session: 'a1', who: ID, name: p, profile: 1, version: p, channel: 'main', start: now - 9, end: now, trouble: p, troubleAt: 'bad', troubleFile: p, troubleLine: p,
      looked: true, lookedBy: p, lookedAt: now, issues: [{ text: p, plugin: p, blocking: true }], checks: [{ name: p, detail: p }] }]
  };
  const ok = (body) => ({ status: 200, body });
  const answer = (route, o) => {
    if (o.method === 'POST') return ok({ ok: true, row: { id: 'l1' } });
    if (route.startsWith('/api/session-logs')) return ok({ session: 'a1', sent: { who: p, at: now, bytes: 1 }, client: { [p]: p }, server: [p], chat: [{ at: now, name: p, text: p, mode: p }] });
    if (route === '/api/gallery/pending') return ok({ pending: [{ name: p, by: p, alt: p, note: p, at: now }] });
    if (route === '/api/public') return ok({ gallery: [{ name: p, by: p, alt: p, url: '/shot/a.png' }] });
    if (route.startsWith('/api/ledger')) return ok({ rows: [{ server: 'main', at: now, kind: p, from: { pid: 1, name: p, account: p }, to: { pid: 2, name: p, account: p },
      gold: 0, things: [{ n: p, desc: p, c: 1 }], backThings: [{ n: p, desc: p, c: 1 }], source: p, where: p }] });
    if (route === '/api/staff/takeback') return ok({ rows: [{ at: now, server: 'main', whoName: p, pid: 1, count: 1, name: p, byName: p, why: p, state: 'done', took: 1, answer: p }] });
    if (route.startsWith('/api/staff/live')) return ok({ server: 'main', at: now, fresh: true, admin: true, actions: ['look', 'kick', 'announce'], speakersOk: true,
      people: [{ pid: 1, name: p, account: p, accountName: p, place: p, cell: p, health: 1 }], speakers: [{ pid: 1, name: p, mode: p }],
      asks: [{ id: 'l1', at: now, act: p, name: p, text: p, why: p, byName: p, state: 'done', said: p, answer: p }], log: { ok: true, lines: [p], next: 1 } });
    if (route === '/api/economy') return ok({ keepDays: 90, servers: { main: { at: now, today: '2026-12-22', names: { wheat: p }, days: { '2026-12-22': { whiterun: { gathered: { wheat: 4, [p]: 2 } } } } } } });
  };
  const open = { '/inbox': ['[data-reply="i1"]', '[data-forget="i1"]'], '/linked': ['[data-open="' + ID + '"]', '[data-act="note"]', '[data-act="unban"]'],
    '/sessions': ['[data-person="' + ID + '"]', '[data-logs="a1"]', '[data-logtab="chat"]'], '/uploads': ['[data-galpend]'], '/ledger': [], '/live': ['[data-liveact]', '[data-livelook]'], '/economy': ['[data-hold]'] };
  for (const at of Object.keys(open)) {
    const h = hubPage({ path: at, data, answer, drawn });
    await h.ready();
    for (const sel of open[at]) { h.press(sel); await h.settle(); if (h.popup() && at !== '/sessions') h.press('[data-close]'); }
  }
  return drawn;
}
async function hubPart() {
  console.log('\nsite\\public\\hub.js, every page and popup:');
  for (const p of PAYLOADS) {
    const drawn = await hubDraws(p);
    const why = [], raw = [];
    drawn.forEach((h) => {
      // The hub's own folds: a log each, a person's sessions, and the chat near a report.
      bad(h.replace(/<\/?details( class="(logf|person)")?( open)?>/g, '')).forEach((w) => { if (why.indexOf(w) < 0) why.push(w + ' in ' + h.slice(0, 60)); });
      // Text that carries markup of its own is nowhere as it was sent.
      if (/[<"]/.test(p) && h.indexOf(p) >= 0) raw.push(h.slice(Math.max(0, h.indexOf(p) - 60), h.indexOf(p) + 40));
    });
    const there = drawn.filter((h) => h.indexOf(hubEsc(p)) >= 0).length;
    yes(JSON.stringify(p).slice(0, 60) + ' shows as words, in ' + there + ' parts' +
      (why.length || raw.length ? ' (' + why.concat(raw).slice(0, 3).join(' | ') + ')' : ''), !why.length && !raw.length && there >= 12);
  }
}

// ---- the esc helpers the pages build with ------------------------------------
console.log('\nthe esc helpers:');
const hubEsc = new Function('return ' + /var esc = (function \(s\) \{[\s\S]*?\n\};)/.exec(HUB)[1].replace(/;$/, ''))();
yes('hub esc escapes the characters that end text and double-quoted attributes',
    hubEsc('<a href="x">&') === '&lt;a href=&quot;x&quot;&gt;&amp;');
const singleQuoted = /=\\'[^']*'\s*\+/.test(HUB) ||
  /=\\'\s*\+/.test(fs.readFileSync(path.join(ROOT, 'site', 'public', 'home.js'), 'utf8'));
yes('no attribute in hub.js or home.js is single quoted, which hub esc would not close', !singleQuoted);

// ---- the CSP ---------------------------------------------------------------
console.log('\nthe content security policy:');
const csp = (/const CSP_HEADER = "([^"]+)"/.exec(SERVER) || [])[1] || '';
const dir = {};
csp.split(';').forEach((d) => { const p = d.trim().split(/\s+/); if (p[0]) dir[p[0]] = p.slice(1); });
// Cloudflare Web Analytics is one other source, by Patrick's answer on
// 22 Oct 2026 (#3218): its beacon script, and where it reports to. Cloudflare
// Turnstile on the report form is the other (#3216): its script and its frame.
yes('script-src is the site itself, Cloudflare\'s analytics beacon and Turnstile, with no unsafe-inline, unsafe-eval or wildcard',
    (dir['script-src'] || []).join(' ') === "'self' https://static.cloudflareinsights.com https://challenges.cloudflare.com");
yes('frame-src is Turnstile\'s frame and nothing else',
    (dir['frame-src'] || []).join(' ') === 'https://challenges.cloudflare.com');
yes('connect-src is the site itself and where that beacon reports',
    (dir['connect-src'] || []).join(' ') === "'self' https://cloudflareinsights.com");
yes('object-src is none', (dir['object-src'] || []).join(' ') === "'none'");
yes('base-uri is self, so an injected <base> cannot move relative scripts', (dir['base-uri'] || []).join(' ') === "'self'");
yes('frame-ancestors is self', (dir['frame-ancestors'] || []).join(' ') === "'self'");
yes('default-src is self', (dir['default-src'] || []).join(' ') === "'self'");
yes('every answer path sends it: send(), the range replies and handle(), each with that answer\'s nonce (#3216)',
    (SERVER.match(/['"]Content-Security-Policy['"]\s*[:,]\s*cspFor\(res\)/gi) || []).length >= 4);
yes('the nonce goes into script-src only, next to self',
    /CSP_HEADER\.replace\("script-src 'self'", "script-src 'self' 'nonce-" \+ n \+ "'"\)/.test(SERVER));

hubPart().catch((e) => yes('the harness ran to the end: ' + (e && e.stack || e), false)).then(() => {
  console.log('');
  console.log(pass + ' passed, ' + fail + ' failed');
  process.exitCode = fail ? 1 : 0;
});
