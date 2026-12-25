/*
  test-4361-hub-control-names.js

      node site\tests\test-4361-hub-control-names.js

  #4361: most of the staff hub's fields were named only by their placeholder,
  which a screen reader does not take as a name, and the buttons that stay
  chosen did not say which one was. This runs the hub (hub-page.js), opens
  every page and every popup it has, reads every control on them, and holds:

    A. every input, select, textarea and button has a name a screen reader
       says: aria-label, aria-labelledby, a <label> for its id or around it,
       or for a button, words of its own. A placeholder is not a name, and a button
       whose only content is a mark such as &times; is not either.
    B. a button the script makes with createElement is given words or a label.
    C. a button that stays chosen says so, run on the hub itself: the tabs of
       the inbox carry aria-selected, true on the open one and false on the
       other, and the marks on a session's logs carry aria-pressed, as drawn
       and again after a save.
*/
'use strict';
const fs = require('fs');
const path = require('path');
const hubPage = require('../../tests/fixtures/hub-page');
const { noComments } = require('../../tests/html-comments');

const REPO = process.env.TS_REPO || path.join(__dirname, '..', '..');
const read = (f) => fs.readFileSync(path.join(REPO, f), 'utf8').split('\r\n').join('\n');
let pass = 0, fail = 0;
function yes(what, cond) {
  if (cond) { pass++; console.log('PASS  ' + what); } else { fail++; console.log('FAIL  ' + what); }
}

// The hub's page and every script it loads from this site.
const HTML = 'site/public/index.html';
const html = read(HTML);
const scripts = [];
html.replace(/<script src="\/([^"]+)"><\/script>/g, function (m, f) {
  if (!/^marked-[\d.]+\.min\.js$/.test(f)) scripts.push('site/public/' + f);
  return m;
});
yes('the hub loads its own scripts (' + scripts.join(', ') + ')', scripts.indexOf('site/public/hub.js') >= 0);

// ------------------------------------------------------- A. every control --
/* The control's name as the page gives it, or ''. */
function nameOf(h, c) {
  const words = (n) => (n ? n.textContent.replace(/\s+/g, ' ').trim() : '');
  const said = (c.getAttribute('aria-label') || '').trim() || words(h.id(c.getAttribute('aria-labelledby') || ''));
  if (said) return said;
  if (c.tagName === 'BUTTON') return /[A-Za-z]/.test(words(c)) ? words(c) : '';
  const own = h.all('label').filter((l) => l.contains(c) || (c.id && l.getAttribute('for') === c.id))[0];
  return words(own);
}
const NOW = Date.now(), ID = '333333333333333333';
const DATA = {
  linked: [{ id: ID, name: 'Bjorn', profiles: [2002, 2003, 2004] }],
  records: { bans: { 'p:2003': { active: true, until: 0, why: 'x', by: 'Aela' } }, notes: {}, names: {},
             pk: { 2004: { at: 1, by: 'Aela', why: 'x', account: ID } } },
  inbox: [{ id: 'i1', kind: 'bug', title: 'a stuck door', state: 'new', at: NOW, discordId: ID },
          { id: 'i2', kind: 'idea', title: 'more lanterns', state: 'closed', at: NOW }],
  sessions: [{ session: 'a1', who: ID, name: 'Bjorn', profile: 2002, channel: 'main', start: NOW - 9000, end: NOW, trouble: 'crashed', troubleAt: 'bad', troubleFile: 'crash.log' }]
    // Enough of them for a person's own search.
    .concat(['a2', 'a3', 'a4'].map((session) => ({ session, who: ID, name: 'Bjorn', channel: 'main', start: NOW - 9000, end: NOW })))
};
const ok = (body) => ({ status: 200, body });
function site(route, opts) {
  if (opts.method === 'POST') return ok({ ok: true, row: { id: 'l1' } });
  if (route.startsWith('/api/session-logs')) return ok({ session: 'a1', sent: { who: ID, at: NOW, bytes: 3 }, client: { 'launcher.log': 'x' }, server: ['y'], chat: [] });
  if (route === '/api/economy') return ok({ keepDays: 90, servers: { main: { at: NOW, today: '2026-12-22', keepDays: 90, names: {},
    days: { '2026-12-22': { whiterun: { gathered: { 'wheat:Skyrim.esm': 4 } } } } } } });
  if (route.startsWith('/api/ledger')) return ok({ rows: [{ server: 'main', at: NOW, kind: 'take', from: null, to: { pid: 2002, name: 'Bjorn', account: ID }, gold: 40, things: [], source: 'a chest', where: 'Riften' }], more: true });
  if (route === '/api/staff/takeback') return ok({ rows: [] });
  if (route.startsWith('/api/staff/live')) return ok({ server: 'main', at: NOW, fresh: true, admin: true, asks: [], speakers: [], speakersOk: true,
    people: [{ pid: 2002, name: 'Bjorn', account: ID, place: 'Riften', cell: 'Riften', health: 9 }, { pid: 2005, name: 'Hulda', place: 'Riften', health: 9 }],
    log: { ok: true, lines: ['z'], next: 1 }, actions: ['announce', 'look', 'message', 'kick', 'silence', 'teleport', 'give'] });
  if (route === '/api/gallery/pending') return ok({ pending: [{ name: 'a.png', by: 'Bjorn', at: NOW }] });
  if (route === '/api/public') return ok({ gallery: [{ name: 'b.png', by: 'Aela' }] });
}
/* Every page, and what is pressed on it to open each popup. */
const OPEN = {
  '/hub': [], '/uploads': ['[data-galdel="a.png"]'], '/economy': ['[data-hold="whiterun"]'],
  '/live': ['#liveann', '[data-liveact]', '[data-livelook]'], '/ledger': ['[data-tb]'], '/sessions': ['[data-person="' + ID + '"]', '[data-logs="a1"]'],
  '/inbox': ['[data-reply="i1"]', '[data-forget="i1"]'],
  '/linked': ['[data-open="' + ID + '"]', '[data-act="note"]', '[data-act="ban"]', '[data-act="unban"]', '[data-act="pk"]', '[data-act="unpk"]']
};
async function everyControl() {
  const bare = [], kinds = {}, popups = [];
  let found = 0;
  const look = (h, where) => ['input', 'select', 'textarea', 'button'].forEach((t) => h.all(t).forEach((c) => {
    found++; kinds[t] = (kinds[t] || 0) + 1;
    if (!nameOf(h, c)) bare.push(where + ' ' + t + ' ' + (c.id || JSON.stringify(c.attrs)));
  }));
  for (const at of Object.keys(OPEN)) {
    const h = await hubPage({ path: at, data: DATA, answer: site }).ready();
    if (h.win.S.at !== h.win.ROUTES[at]) bare.push(at + ' did not open');
    look(h, at);
    for (const sel of OPEN[at]) {
      if (!h.one(sel)) { bare.push(at + ' has no ' + sel); continue; }
      h.press(sel);
      await h.settle();
      if (h.popup()) popups.push(h.text('boxhead'));
      look(h, at + ' ' + sel);
      if (h.popup()) h.press('[data-close]');
    }
  }
  return { bare, found, kinds, popups };
}

// ------------------------------------------- B. createElement'd controls --
// Comments say "<button>" in prose; only code builds controls.
const files = [HTML].concat(scripts.filter((f) => fs.existsSync(path.join(REPO, f))));
const sources = files.map((f) => ({ file: f, src: /\.html$/.test(f) ? noComments(read(f))
  : read(f).replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '') }));
const made = [];
sources.forEach((s) => {
  const re = /(\w+)\s*=\s*document\.createElement\('(input|select|textarea|button)'\)/g;
  let m;
  while ((m = re.exec(s.src))) {
    const after = s.src.slice(m.index, m.index + 600);
    const v = m[1]; // \w+ only, so nothing in it means anything to a RegExp
    const ok = new RegExp('\\b' + v + '\\.textContent\\s*=\\s*\'[^\']*[A-Za-z]').test(after) ||
               new RegExp('\\b' + v + '\\.setAttribute\\(\'aria-label\'').test(after);
    made.push({ where: s.file + ':' + s.src.slice(0, m.index).split('\n').length, ok: ok });
  }
});
const unnamedMade = made.filter((x) => !x.ok);
yes('B every control the script makes itself is given words or a label (' + made.length + ' made' +
    (unnamedMade.length ? '; none: ' + unnamedMade.map((x) => x.where).join(', ') : '') + ')', unnamedMade.length === 0);

// ---------------------------------------------------- C. what is chosen --
(async () => {
  const all = await everyControl();
  yes('A the hub shows controls to check (' + all.found + ' found, ' + all.popups.length + ' popups: ' + all.popups.join(', ') + ')',
    all.found >= 100 && all.popups.length >= 12 && ['input', 'select', 'textarea', 'button'].every((t) => all.kinds[t] > 0));
  yes('A every input, select, textarea and button has a name a screen reader says' +
    (all.bare.length ? ' (none: ' + all.bare.join(' | ') + ')' : ''), all.bare.length === 0);

  const row = (id, state) => ({ id, kind: 'bug', title: id, state, at: 1 });
  let h = await hubPage({ path: '/inbox', data: { inbox: [row('i1', 'new'), row('i2', 'closed')] } }).ready();
  const tabs = () => h.all('[data-inboxtab]').map((b) => b.getAttribute('aria-selected')).join();
  yes('C the inbox opens on New, and says so (' + tabs() + ')', tabs() === 'true,false');
  h.press('[data-inboxtab="done"]');
  yes('C and on Done once it is pressed (' + tabs() + ')', tabs() === 'false,true' && !!h.one('[data-reopen="i2"]'));

  const crash = { session: 'a1', who: '1', name: 'Bjorn', profile: 1, channel: 'main', start: 1, end: 2, trouble: 'crashed', troubleAt: 'bad', troubleFile: 'crash.log' };
  h = await hubPage({ path: '/sessions', data: { sessions: [crash] }, answer: (p, o) =>
    (/^\/api\/session-logs/.test(p) ? { status: 200, body: { session: 'a1', sent: { who: '1', at: 2, bytes: 1 }, client: {}, server: [], chat: [] } }
      : p === '/api/session-looked' || p === '/api/session-keep' ? { status: 200, body: Object.assign({ ok: true }, JSON.parse(o.body)) } : undefined) }).ready();
  h.press('[data-person="1"]');
  h.press('[data-logs="a1"]');
  await h.settle();
  const on = (id) => h.id(id).getAttribute('aria-pressed');
  yes('C a session\'s marks read not pressed as drawn', on('logkeep') === 'false' && on('loglooked') === 'false');
  h.press('#loglooked');
  await h.settle();
  yes('C after a save, that mark reads pressed and the other does not', on('loglooked') === 'true' && on('logkeep') === 'false');
  h.press('#logkeep');
  await h.settle();
  h.press('#loglooked');
  await h.settle();
  yes('C and not once it is taken off', on('loglooked') === 'false' && on('logkeep') === 'true');

  console.log('\n' + pass + ' passed, ' + fail + ' failed');
  process.exitCode = fail ? 1 : 0;
})().catch((e) => { console.log('FAIL  the harness itself threw: ' + String(e && e.stack || e).replace(/\n/g, '\n      ')); process.exitCode = 1; });
