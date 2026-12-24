'use strict';
/*
  test-4393-public-data-once.js

      node site\tests\test-4393-public-data-once.js
      node site\tests\test-4393-public-data-once.js <another home.js>

  Issue #4393. Every public page asks the site for its public data
  (/api/public). The gallery page asked twice on every load: once for its
  pictures and once more in the part of the page script every page runs, for
  the status line, the news and the front page's pictures. And the answer
  carried no ETag, so a browser fetched the whole of it every time. This holds:

    A  ONE ASK A LOAD. site\public\home.js, run in a stand-in page at each
       public page, asks for /api/public once, and only once, per load.
       The stand-in answers as a browser does: a body read a second time is
       refused (#5775). The #4393 harness answered with a json() that could
       be called any number of times, so a home.js that kept the raw answer
       for two readers would have passed it and failed in every browser.
    B  304 WHEN NOTHING CHANGED. A copy of the site answers /api/public with
       an ETag; asked again with it, it answers 304 with no body; with a
       weak copy of the tag (W/, as a proxy that compresses sends it) or the
       tag in a list, 304 too; with another tag, the whole answer; and once
       the answer changes, a new tag and the whole answer.
    C  BOTH READERS GET IT (#5775). On /gallery the gallery's pictures and
       the part every page runs (the status line and the news) both draw
       from that one answer, and back to the page from another (pageshow)
       asks afresh and draws the status line again.

  Nothing leaves the machine. The scratch folder is removed at the end.
*/
const fs = require('fs');
const path = require('path');
const os = require('os');
const http = require('http');
const vm = require('vm');
const crypto = require('crypto');
const { spawn } = require('child_process');
const siteFiles = require('../../tests/site-files');
// The page's own timers (a request's give-up timer, a line's fade) are
// unref'd, as a page's timers never hold a process open: node ends when
// the harness is done, not when a page timer it never waits on fires (#6036).
const pageTimeout = (fn, ms, ...args) => setTimeout(fn, ms, ...args).unref();

const ROOT = path.join(__dirname, '..', '..');
const HOME_JS = fs.readFileSync(path.resolve(process.argv[2] || path.join(ROOT, 'site', 'public', 'home.js')), 'utf8');

let pass = 0, fail = 0;
function yes(what, cond, why) {
  if (cond) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what + (why ? '\n      ' + String(why).trim().split('\n').join('\n      ') : '')); }
}
const tick = () => new Promise((ok) => setImmediate(ok));

/* ---- a stand-in page for home.js (as test-4389-report-gallery-a11y.js) --- */
function anything(name) {
  const data = {};
  return new Proxy(function () { }, {
    get(t, k) {
      if (k === Symbol.toPrimitive) return (hint) => (hint === 'number' ? 0 : '');
      if (k === 'then') return undefined;
      if (Object.prototype.hasOwnProperty.call(data, k)) return data[k];
      return anything(name + '.' + String(k));
    },
    set(t, k, v) { data[k] = v; return true; },
    apply() { return anything(name + '()'); },
    construct() { return anything('new ' + name); }
  });
}
function element(id) {
  const e = { id: id, listeners: {}, attrs: {}, kids: {} };
  const base = {
    addEventListener(type, fn) { (e.listeners[type] = e.listeners[type] || []).push(fn); },
    setAttribute(k, v) { e.attrs[k] = String(v); },
    getAttribute(k) { return Object.prototype.hasOwnProperty.call(e.attrs, k) ? e.attrs[k] : null; },
    insertAdjacentHTML() { },
    querySelector(sel) { return (e.kids[sel] = e.kids[sel] || element(id + ' ' + sel)).el; },
    querySelectorAll() { return []; },
    appendChild() { }, removeChild() { }, focus() { }, click() { }, blur() { },
    classList: { add() { }, remove() { }, toggle() { }, contains() { return false; } },
    style: {}, children: [], dataset: {}
  };
  e.el = new Proxy({}, {
    get(t, k) {
      if (Object.prototype.hasOwnProperty.call(e, 'p_' + String(k))) return e['p_' + String(k)];
      if (Object.prototype.hasOwnProperty.call(base, k)) return base[k];
      return undefined;
    },
    set(t, k, v) { e['p_' + String(k)] = v; return true; }
  });
  return e;
}
const PUBLIC_ANSWER = { open: false, invite: '', patreon: '', status: { up: true, online: 3, max: 30 },
  gallery: [], galleryTotal: 0, galleryNext: null, news: [], files: [], lines: [] };
/* An answer as a browser's fetch gives it: its body can be read once, and a
   second read is refused, as a browser refuses it. */
function bodyOnce(data) {
  let read = false;
  return { ok: true, status: 200, json: () => {
    if (read) return Promise.reject(new TypeError('Failed to execute \'json\' on \'Response\': body stream already read'));
    read = true;
    return Promise.resolve(JSON.parse(JSON.stringify(data)));
  } };
}
async function asksOn(pathname, persisted) {
  const els = {};
  const byId = (id) => (els[id] = els[id] || element(id)).el;
  const asked = [];
  const fetchStub = (url) => {
    asked.push(String(url));
    // /api/public answers, so whatever runs after it runs; anything else
    // never does, which asks nothing more of the page than a slow site would.
    if (!String(url).startsWith('/api/public')) return new Promise(() => { });
    return Promise.resolve(bodyOnce(PUBLIC_ANSWER));
  };
  const document = anything('document');
  const doc = new Proxy({}, {
    get(t, k) {
      if (k === 'getElementById') return byId;
      if (k === 'title') return 'Thornswood';
      if (k === 'cookie') return '';
      if (k === 'querySelectorAll') return () => [];
      return document[k];
    },
    set() { return true; }
  });
  const win = anything('window');
  win.AbortController = AbortController;
  win.matchMedia = () => ({ matches: false });
  const heard = {};
  win.addEventListener = (type, fn) => { (heard[type] = heard[type] || []).push(fn); };
  const ctx = {
    window: win, document: doc, fetch: fetchStub, console: { log() { }, error() { } },
    location: { pathname: pathname, hash: '', protocol: 'https:', reload() { } },
    localStorage: { getItem() { return null; }, setItem() { }, removeItem() { } },
    navigator: anything('navigator'), setTimeout: pageTimeout, clearTimeout, setInterval() { return 0; }, clearInterval() { },
    requestAnimationFrame() { }, AbortController, URL
  };
  vm.createContext(ctx);
  let threw = null;
  try { vm.runInContext(HOME_JS, ctx, { filename: 'home.js' }); } catch (e) { threw = e; }
  for (let i = 0; i < 30; i++) await tick();
  const drawn = () => ({
    body: String(els.pagebody ? els.pagebody.p_innerHTML || '' : ''),
    live: String(els.livetext ? els.livetext.p_textContent || '' : ''),
    online: String(els.figOnline ? els.figOnline.p_textContent || '' : ''),
    news: String(els.releases ? els.releases.p_innerHTML || '' : '')
  });
  const first = drawn();
  let back = null;
  if (persisted) {
    if (els.livetext) els.livetext.p_textContent = els.figOnline.p_textContent = '';
    for (const fn of heard.pageshow || []) fn({ persisted: true });
    for (let i = 0; i < 30; i++) await tick();
    back = drawn();
  }
  return { asked, threw, first, back };
}

function get(port, where, headers) {
  return new Promise((done) => {
    http.get({ host: '127.0.0.1', port: port, path: where, headers: headers || {}, agent: false }, (res) => {
      const parts = [];
      res.on('data', (d) => parts.push(d));
      res.on('end', () => done({ status: res.statusCode, headers: res.headers, body: Buffer.concat(parts) }));
    }).on('error', (e) => done({ status: 0, headers: {}, body: Buffer.from(String(e)) }));
  });
}

(async () => {
  // ---- A. one ask a load ---------------------------------------------------
  for (const page of ['/', '/gallery', '/downloads', '/rules', '/world', '/join', '/help', '/news', '/roadmap', '/report']) {
    const r = await asksOn(page);
    const pub = r.asked.filter((u) => u.startsWith('/api/public'));
    yes('A ' + page + ' asks for the public data once a load (' + pub.length + ': ' + pub.join(', ') + ')' +
      (r.threw ? ' [home.js threw: ' + r.threw.message + ']' : ''), !r.threw && pub.length === 1);
  }

  // ---- C. both readers get it ----------------------------------------------
  {
    const r = await asksOn('/gallery', true);
    const pub = r.asked.filter((u) => u.startsWith('/api/public'));
    yes('C1 /gallery draws its pictures from the one answer' + (r.threw ? ' [home.js threw: ' + r.threw.message + ']' : ''),
      /<h1>From the world<\/h1>/.test(r.first.body) && !/Could not load it/.test(r.first.body), r.first.body.slice(0, 200));
    yes('C2 and the status line draws from it too (' + JSON.stringify([r.first.live, r.first.online]) + ')', r.first.live === 'Main online' && r.first.online === '3 of 30');
    yes('C3 and so does the news (' + JSON.stringify(r.first.news) + ')', /No releases yet\./.test(r.first.news));
    yes('C4 back to the page (pageshow) asks afresh (' + pub.length + ' asks in all)', pub.length === 2);
    yes('C5 and draws the status line again (' + JSON.stringify(r.back && [r.back.live, r.back.online]) + ')', !!r.back && r.back.live === 'Main online' && r.back.online === '3 of 30');
  }

  // ---- B. 304 when nothing changed ----------------------------------------
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ts-4393-'));
  let srv = null;
  try {
    siteFiles.copy(dir);
    fs.mkdirSync(path.join(dir, 'data', 'site'), { recursive: true });
    fs.copyFileSync(path.join(ROOT, 'site', 'data', 'site', 'lines.md'), path.join(dir, 'data', 'site', 'lines.md'));
    fs.writeFileSync(path.join(dir, 'config.json'), JSON.stringify({
      password: crypto.randomBytes(12).toString('hex'),
      discord: { clientId: '', clientSecret: '', botToken: '', guildId: '', invite: '' },
      botKey: crypto.randomBytes(16).toString('hex'), admins: [], secret: crypto.randomBytes(32).toString('hex'),
      gameCheckPort: 1, onlineFile: path.join(dir, 'online.json')
    }));
    let port = 0;
    let out = '';
    srv = spawn(process.execPath, ['server.js'], {
      cwd: dir, env: Object.assign({}, process.env, { THORNSWOOD_DOCS_PORT: '0', THORNSWOOD_DOCS_LOCAL: '1',
        THORNSWOOD_GITHUB_API: 'http://127.0.0.1:1', THORNSWOOD_CHAT_DIR: path.join(dir, 'chat') })
    });
    srv.stdout.on('data', (d) => { out += d; });
    srv.stderr.on('data', (d) => { out += d; });
    // No clock of its own: the harness clock stops a copy that never speaks (#5882).
    await siteFiles.listening(srv).catch(() => {});
    yes('a copy of the site starts', siteFiles.saidPort(out) > 0, out);
    port = siteFiles.saidPort(out);

    const WHERE = '/api/public?galleryLimit=24';
    const first = await get(port, WHERE);
    const tag = first.headers.etag;
    yes('B1 /api/public answers 200 with an ETag (' + first.status + ', ' + tag + ')', first.status === 200 && !!tag && /^"[^"]+"$/.test(tag));
    // With no tag at all the rest still runs, asked with one that cannot match,
    // so each says what it saw rather than the harness stopping at B1.
    const held = tag || '"no-tag-given"';
    const again = await get(port, WHERE, { 'if-none-match': held });
    yes('B2 asked again with that tag, unchanged: 304 with no body (' + again.status + ', ' + again.body.length + ' bytes)',
      again.status === 304 && again.body.length === 0);
    yes('B3 and the 304 carries the same tag and stays no-cache', !!tag && again.headers.etag === tag && again.headers['cache-control'] === 'no-cache');
    const weak = await get(port, WHERE, { 'if-none-match': 'W/' + held });
    yes('B4 a weak copy of the tag, as a proxy that compresses sends it, is 304 too (' + weak.status + ')', weak.status === 304 && weak.body.length === 0);
    const listed = await get(port, WHERE, { 'if-none-match': '"other", ' + held });
    yes('B5 so is the tag in a list (' + listed.status + ')', listed.status === 304);
    const other = await get(port, WHERE, { 'if-none-match': '"not-this-one"' });
    yes('B6 another tag gets the whole answer (' + other.status + ')', other.status === 200 && other.body.equals(first.body));
    fs.unlinkSync(path.join(dir, 'data', 'site', 'lines.md'));
    const changed = await get(port, WHERE, { 'if-none-match': held });
    yes('B7 once the answer changes, the old tag gets the whole new answer and a new tag (' + changed.status + ')',
      changed.status === 200 && !changed.body.equals(first.body) && !!changed.headers.etag && changed.headers.etag !== tag);
  } finally {
    if (srv) await new Promise((ok) => { srv.on('exit', ok); try { srv.kill(); } catch (e) { ok(); } setTimeout(ok, 3000).unref(); });
    fs.rmSync(dir, { recursive: true, force: true });
  }

  console.log('\n' + pass + ' passed, ' + fail + ' failed');
  process.exitCode = fail ? 1 : 0;
})().catch((e) => { console.log('FAIL  the harness itself threw: ' + String(e && e.stack || e).replace(/\n/g, '\n      ')); process.exitCode = 1; });
