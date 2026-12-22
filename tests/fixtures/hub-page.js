'use strict';
/*
  The staff hub in a stand-in page: site/public/index.html and hub.js as they
  ship, on panel-page.js's document, with the site's answers scripted.

      const hub = require('../../tests/fixtures/hub-page')({
        path: '/inbox', data: { inbox: [...] }, answer: (path, opts) => ({ status: 200, body: {} })
      });
      await hub.ready();
      hub.press('[data-dismiss="i1"]');
      await hub.settle();
      hub.spoken();

  answer() gives { status, body }, a promise of that, 'down' for no answer at
  all, or nothing for one that never comes. data is what /api/all says until
  answer() gives that path an answer of its own. A list in the address (?find=)
  goes in search. drawn, a list, is given every piece of HTML the hub draws.
*/
const fs = require('fs');
const path = require('path');
const makePage = require('./panel-page');

const PUBLIC = path.join(process.env.TS_REPO || path.join(__dirname, '..', '..'), 'site', 'public');
const read = (f) => fs.readFileSync(path.join(PUBLIC, f), 'utf8').split('\r\n').join('\n');

const ADMIN = { member: true, dev: true, admin: true, name: 'Aela' };
const LEVELS = { live: 'staff', uploads: 'staff', linked: 'admin', sessions: 'admin', inbox: 'admin', economy: 'admin', ledger: 'admin' };

/* What a browser gives a form field, a dialog and any element that
   panel-page.js's panels never ask for. */
function more(el) {
  Object.defineProperty(el, 'attributes', { get() {
    return this.getAttributeNames().map((name) => ({ name, value: this.getAttribute(name) }));
  } });
  Object.defineProperty(el, 'dataset', { get() {
    const out = {};
    this.getAttributeNames().forEach((n) => {
      if (n.startsWith('data-')) out[n.slice(5).replace(/-([a-z])/g, (m, c) => c.toUpperCase())] = this.getAttribute(n);
    });
    return out;
  } });
  if (el.tagName === 'INPUT') el.value = el.getAttribute('value') || '';
  if (el.tagName === 'SELECT') {
    let chosen;
    Object.defineProperty(el, 'options', { get() { return this.querySelectorAll('option'); } });
    Object.defineProperty(el, 'value', {
      get() {
        if (chosen !== undefined) return chosen;
        const on = this.options.filter((o) => o.hasAttribute('selected'))[0] || this.options[0];
        return on ? on.getAttribute('value') : '';
      },
      set(v) { chosen = String(v); }
    });
  }
  if (el.tagName === 'DIALOG') {
    el.open = false;
    el.showModal = function () { this.open = true; };
    el.close = function () { if (this.open) { this.open = false; if (this.onclose) this.onclose(); } };
  }
}

function hubPage(o) {
  o = o || {};
  const p = makePage(more), box = p.win, doc = p.doc;
  const html = read('index.html');
  doc.body.innerHTML = html.slice(html.indexOf('<body>') + 6, html.indexOf('</body>')).replace(/<!--[\s\S]*?-->/g, '');
  // What had the focus and was taken out of the page leaves it on the body.
  let on = doc.body;
  // Every piece of HTML the hub hands the page, when the caller keeps a list.
  if (o.drawn) p.onHtml = (h) => o.drawn.push(h);
  Object.defineProperty(doc, 'activeElement', {
    get() { return on && doc.contains(on) ? on : doc.body; }, set(v) { on = v; }
  });

  const hub = { win: box, doc, page: p, calls: [], pushed: [], replaced: [], timers: [], frames: new Map(), downloads: [] };
  hub.answer = o.answer || (() => undefined);
  let next = 0;
  box.requestAnimationFrame = (fn) => { hub.frames.set(++next, fn); return next; };
  box.cancelAnimationFrame = (id) => { hub.frames.delete(id); };
  box.setTimeout = (fn, ms) => { hub.timers.push({ fn, ms }); return hub.timers.length; };
  box.setInterval = (fn, ms) => { hub.timers.push({ fn, ms, every: true }); return hub.timers.length; };
  box.matchMedia = () => ({ matches: false, addEventListener() {} });
  box.scrollTo = () => {};
  box.location = { pathname: o.path || '/hub', search: o.search || '', href: '', reload() { hub.reloaded = true; } };
  box.history = { pushState: (s, t, u) => { hub.pushed.push(u); box.location.pathname = u; }, replaceState: (s, t, u) => hub.replaced.push(u) };
  box.URLSearchParams = URLSearchParams;
  box.navigator = { clipboard: { writeText: () => Promise.resolve() } };
  box.confirm = box.alert = (words) => { throw new Error('the hub opened a browser box: ' + words); };
  const me = o.me || ADMIN;
  const asked = new Set();
  box.fetch = async (url, opts) => {
    hub.calls.push({ path: url, method: (opts && opts.method) || 'GET', body: opts && opts.body ? JSON.parse(opts.body) : undefined });
    const mine = {};
    asked.add(mine);
    let a;
    try { a = await hub.answer(url, opts || {}); } finally { asked.delete(mine); }
    if (a === undefined && url === '/api/hello') a = { status: 200, body: Object.assign({ discord: true }, me) };
    if (a === undefined && url === '/api/all') a = { status: 200, body: Object.assign({ me, level: o.level || LEVELS }, o.data || {}) };
    if (a === undefined) return new Promise(() => {});
    if (a === 'down') throw new TypeError('Failed to fetch');
    return { ok: a.status >= 200 && a.status < 300, status: a.status,
      json: () => a.body === undefined ? Promise.reject(new SyntaxError('not JSON')) : Promise.resolve(JSON.parse(JSON.stringify(a.body))) };
  };

  hub.frame = () => { const ready = Array.from(hub.frames.values()); hub.frames.clear(); ready.forEach((fn) => fn()); };
  // Every answer that has come, and what the page does with it.
  hub.tick = async () => {
    for (let quiet = 0; quiet < 12;) {
      await new Promise((r) => setImmediate(r));
      quiet = asked.size ? 0 : quiet + 1;
    }
  };
  hub.settle = async () => { await hub.tick(); hub.frame(); hub.frame(); await hub.tick(); };
  hub.ready = async () => { await hub.settle(); return hub; };
  hub.all = (sel) => doc.querySelectorAll(sel);
  hub.one = (sel) => doc.querySelector(sel);
  hub.id = (id) => doc.getElementById(id);
  hub.html = (id) => hub.id(id || 'page').innerHTML;
  hub.text = (id) => hub.id(id || 'page').textContent.replace(/\s+/g, ' ').trim();
  hub.focused = () => doc.activeElement;
  // As a keyboard does it: focus, then the click, which the page's own
  // listeners may stop.
  hub.press = (what) => {
    const b = typeof what === 'string' ? hub.one(what) : what;
    if (!b) throw new Error('nothing to press at ' + what);
    b.focus();
    const ev = p.fire(b, 'click');
    if (!ev.stopped && b.onclick) b.onclick(ev);
    return ev;
  };
  hub.type = (what, words) => {
    const i = typeof what === 'string' ? hub.one(what) : what;
    if (!i) throw new Error('nothing to type in at ' + what);
    i.focus(); i.value = words;
    if (i.oninput) i.oninput({ target: i });
  };
  hub.pick = (what, value) => { const s = hub.one(what); s.value = value; if (s.onchange) s.onchange({ target: s }); };
  hub.popup = () => (hub.id('box').open ? hub.id('box') : null);
  hub.spoken = () => hub.id('hubsaid').textContent;
  hub.sent = (url) => hub.calls.filter((c) => c.path === url);
  if (o.run !== false) p.run('hub.js', read('hub.js'));
  return hub;
}
module.exports = hubPage;
