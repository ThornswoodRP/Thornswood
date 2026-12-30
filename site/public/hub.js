
/*
  One page, real addresses. Every section is its own URL, the back button
  works, and the server hands the same file to every address and this reads the
  address and draws that section.

  Two tiers. Discord makes you staff or an admin. The server decides which is
  which and simply does not send what you may not see, so the page only has to
  decide what to draw, never what to hide. Staff is the access.dev roles and it
  opens the pages the server marks 'staff': the Gallery page with the gallery
  doors under it (#742), and Live.

  HOW A PAGE IS DRAWN. Its heading and its controls once, by drawX; its rows
  by fillX into a box of their own, again whenever what they show changed. So
  a list that updates while it is open never takes away a box somebody is
  typing in. paint() puts the rows in and keeps the focus.

  No sentences on these pages that explain them (Patrick, round seven):
  labels, values, buttons, what an action did and what went wrong.
*/

/* ---------------------------------------------------------------- state -- */
var S = {
  me:{member:false,admin:false,dev:false,name:''}, level:{},
  inbox:[], linked:[], sessions:[], records:{bans:{}, notes:{}, pk:{}, names:{}},
  invite:'', at:'home', discord:false, was:''
};

var ROUTES = {
  '/hub':'home',
  '/uploads':'uploads', '/linked':'linked', '/sessions':'sessions', '/inbox':'inbox',
  '/economy':'economy', '/ledger':'ledger', '/live':'live', '/hub/roadmap':'roadmap'
};
var PATHS = {};
Object.keys(ROUTES).forEach(function (u) { PATHS[ROUTES[u]] = u; });

var LABELS = {
  home: 'Home', live: 'Live', uploads: 'Gallery', sessions: 'Play sessions', linked: 'Linked accounts',
  inbox: 'Inbox', economy: 'Hold economy', ledger: 'Gold and trades', roadmap: 'Roadmap'
};
var GROUPS = [
  { label:'',     keys:['home'] },
  { label:'Hub',  keys:['live','uploads','sessions','linked','inbox','economy','ledger','roadmap'] }
];

var el = function (id) { return document.getElementById(id); };
var esc = function (s) {
  return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) {
    return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c];
  });
};
function label(k) { return LABELS[k] || k; }
/* The level the server sent for this page, against who the server says we are.
   'staff' is the access.dev roles (site/config.example.json), which is who the gallery doors behind /uploads let in (#742).
   The server's dev already folds admin in; admin is named here as well so the
   page does not quietly depend on that being true at the other end. */
function maySee(k) {
  if (k === 'home') return true;
  if (k === 'live' && S.me.sharedLive) return true;
  if (S.level[k] === 'admin') return !!S.me.admin;
  if (S.level[k] === 'staff') return !!(S.me.dev || S.me.admin);
  return true;
}
/* Staff of any kind: who the hub opens for at all. */
function inHub() { return !!(S.me.admin || S.me.dev || S.me.sharedLive); }
/* The word the server put on this page, shown beside its name so a tab says
   whether it is an admin page or a staff one rather than always saying admin. */
function levelTag(k) {
  return S.level[k] ? '<span class="key">' + esc(S.level[k]) + '</span>' : '';
}

function api(path, opts) {
  opts = opts || {};
  opts.credentials = 'same-origin';
  return fetch(path, opts);
}
function each(root, sel, fn) {
  Array.prototype.forEach.call(root.querySelectorAll(sel), fn);
}

/* ------------------------------------------------------- why it refused -- */
/* Why the site refused, in one place (#4187). Every caller used to write its
   own blanket line ("did not save", "Not that one.") and none read the
   answer, so a person signed out, a member who is not an admin and a site
   that was down were all told the same thing, and a 429 that says how long
   to wait was hidden. The site's own sentence first, then its short error,
   then what the status means; 0 is no answer at all. */
function siteSaid(j) {
  if (j && typeof j.message === 'string' && j.message) return j.message;
  if (j && typeof j.error === 'string' && j.error) return j.error;
  return '';
}
function whyWords(status, j) {
  var s = siteSaid(j);
  if (s) return s;
  if (status === 401) return 'you are signed out, so sign in again first';
  if (status === 403) return 'only admins can do that';
  if (status === 429) return 'too many tries just now, so wait a minute and try again';
  if (!status || status >= 500) return 'could not reach the site';
  return 'the site answered ' + status;
}
/* The same reason as a sentence of its own, for the line under a form. */
function sentence(s) {
  s = String(s || '').replace(/[.\s]+$/, '');
  return s ? s.charAt(0).toUpperCase() + s.slice(1) + '.' : '';
}
/* Sends one change and hands back the site's answer, or fails with the
   reason as a sentence. An answer that says ok and cannot be read is a
   failure too: nobody knows what it did. */
function send(path, body, method) {
  return api(path, { method: method || 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
    .then(function (r) {
      return r.json().catch(function () {
        return r.ok ? { ok: false, error: 'the site\'s answer could not be read' } : {};
      }).then(function (j) {
        j = j || {};
        if (r.ok && j.ok !== false) return j;
        var e = new Error(sentence(whyWords(r.status, j)));
        e.answer = j;
        throw e;
      });
    }, function () { throw new Error(sentence(whyWords(0))); });
}
function readJson(path) {
  return api(path).then(function (r) {
    return r.json().catch(function () {
      if (r.ok) throw new Error('its answer could not be read');
      return {};
    }).then(function (j) {
      if (!r.ok) throw new Error(whyWords(r.status, j));
      return j;
    });
  }, function () { throw new Error(whyWords(0)); });
}

/* ------------------------------------------------------ what was said ---- */
/* Says what an action did in the hub's one live region (#4421), #hubsaid in
   index.html, which no redraw replaces. It is the line at the foot of the
   window too, and goes after a while. Leave a cleared render turn before
   publishing, including identical results (#5858). This exposes a new change;
   what is spoken still depends on the browser and assistive technology. */
var SAID_MS = 8000;
var announceFrame = 0, announceRequest = 0, announceGone = 0;
function announce(t) {
  var request = ++announceRequest;
  if (announceFrame) { cancelAnimationFrame(announceFrame); announceFrame = 0; }
  clearTimeout(announceGone);
  var s = el('hubsaid');
  if (!s) return;
  s.textContent = '';
  var words = String(t || '');
  if (!words) return;
  function current() { return request === announceRequest && el('hubsaid') === s; }
  announceFrame = requestAnimationFrame(function () {
    if (!current()) return;
    announceFrame = requestAnimationFrame(function () {
      if (!current()) return;
      announceFrame = 0;
      s.textContent = words;
      announceGone = setTimeout(function () { if (current()) s.textContent = ''; }, SAID_MS);
    });
  });
}

/* ---------------------------------------------------------------- times -- */
var MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
function two(n) { return (n < 10 ? '0' : '') + n; }
/* 2 Nov, and 2 Nov 2025 for another year. */
function dayOf(ms) {
  var t = new Date(Number(ms));
  if (!Number(ms) || isNaN(t.getTime())) return '';
  return t.getDate() + ' ' + MONTHS[t.getMonth()] +
    (t.getFullYear() === new Date().getFullYear() ? '' : ' ' + t.getFullYear());
}
/* 16 Dec, 9:20 PM, on this machine's own clock, the time never broken in two. */
function when(ms) {
  var t = new Date(Number(ms));
  var h = t.getHours();
  return dayOf(ms) && dayOf(ms) + ', ' + (h % 12 || 12) + ':' + two(t.getMinutes()) + (h < 12 ? '\u00a0AM' : '\u00a0PM');
}
/* 16 Dec 21:20 UTC, for what is read beside a log, whose stamps are UTC. */
function whenUtc(ms) {
  var t = new Date(Number(ms));
  if (!Number(ms) || isNaN(t.getTime())) return '';
  return t.getUTCDate() + ' ' + MONTHS[t.getUTCMonth()] +
    (t.getUTCFullYear() === new Date().getUTCFullYear() ? '' : ' ' + t.getUTCFullYear()) +
    ' ' + two(t.getUTCHours()) + ':' + two(t.getUTCMinutes()) + ' UTC';
}
/* How many midnights ago: 0 is today. */
function daysAgo(ms) {
  var a = new Date(Number(ms)), b = new Date();
  return Math.round((Date.UTC(b.getFullYear(), b.getMonth(), b.getDate()) -
                     Date.UTC(a.getFullYear(), a.getMonth(), a.getDate())) / 86400000);
}
function lately(ms) {
  if (!Number(ms)) return 'never';
  var n = daysAgo(ms);
  return n <= 0 ? 'today' : n === 1 ? 'yesterday' : n < 7 ? n + ' days ago' : dayOf(ms);
}
function ago(ms) {
  var m = Math.floor((Date.now() - Number(ms)) / 60000);
  if (m < 1) return 'just now';
  if (m < 60) return m + ' min ago';
  if (m < 720) return Math.floor(m / 60) + ' h ago';
  return daysAgo(ms) < 1 ? 'today' : lately(ms);
}
function number(n) { return Number(n || 0).toLocaleString('en-US'); }

/* -------------------------------------------------------------- drawing -- */
/* Every page's one top heading (#5033). tabindex -1 lets go() put focus on
   it at a page change without adding a stop to the Tab order. */
function head(extra) {
  return '<div class="crumb"><a href="/hub">Thornswood</a> / ' + esc(label(S.at)) + '</div>' +
    '<div class="row"><h1 class="grow" tabindex="-1">' + esc(label(S.at)) + '</h1>' + (extra || '') + '</div>';
}
function picker(id, name, options, value) {
  return '<select class="in" id="' + id + '" aria-label="' + esc(name) + '">' + options.map(function (o) {
    return '<option value="' + esc(o[0]) + '"' + (String(value) === o[0] ? ' selected' : '') + '>' + esc(o[1]) + '</option>';
  }).join('') + '</select>';
}
function finder(id, words, value) {
  return '<input type="search" class="in find" id="' + id + '" aria-label="' + esc(words) + '" placeholder="' + esc(words) +
    '" value="' + esc(value) + '">';
}
var SERVERS = [['main', 'Main'], ['dev', 'Dev']];
/* Date ordering shared by the hub lists. */
var DATE_ORDER = { linked: 'newest', inbox: 'newest', gallery: 'newest', ledger: 'newest' };
function orderControl(key) {
  return picker(key + 'Order', 'Sort', [['newest', 'Newest first'], ['oldest', 'Oldest first']], DATE_ORDER[key]);
}
function wireOrder(key, again) {
  var control = el(key + 'Order');
  if (control) control.onchange = function () { DATE_ORDER[key] = control.value; again(); };
}
function dateOrder(rows, key, date) {
  return rows.slice().sort(function (a, b) {
    return (DATE_ORDER[key] === 'oldest' ? 1 : -1) * ((Number(date(a)) || 0) - (Number(date(b)) || 0));
  });
}
/* A table. heads: [name, class], and a cell carries its column's name, which
   a phone shows in place of the heading row. */
function table(heads, rows) {
  return '<div class="tw"><table><thead><tr>' + heads.map(function (h) {
    return '<th' + (h[1] ? ' class="' + h[1] + '"' : '') + '>' + esc(h[0]) + '</th>';
  }).join('') + '</tr></thead><tbody>' + rows + '</tbody></table></div>';
}
function cell(name, html, cls) {
  return '<td data-label="' + esc(name) + '"' + (cls ? ' class="' + cls + '"' : '') + '>' + html + '</td>';
}
/* How to find a thing again once its box is drawn anew: its id, or what its
   data- attributes say it is for. */
function keyOf(a) {
  if (a.id) return '[id="' + a.id + '"]';
  var out = '';
  Array.prototype.forEach.call(a.attributes || [], function (x) {
    if (x.name.indexOf('data-') === 0) out += '[' + x.name + '="' + x.value.replace(/["\\]/g, '\\$&') + '"]';
  });
  return out;
}
/* Puts html in the box with this id, and says whether anything changed.
   The same html again is left alone, so a list asked for twice a minute only
   moves when it has something new. What had the focus in it has it again,
   with the caret where it was, and a table scrolled sideways stays there. */
function paint(id, html) {
  var box = el(id);
  if (!box || box.painted === html) return false;
  var a = document.activeElement;
  var key = a && a !== box && box.contains && box.contains(a) ? keyOf(a) : '';
  var from = null, to = null;
  if (key && /^(INPUT|TEXTAREA)$/.test(a.tagName || '')) { from = a.selectionStart; to = a.selectionEnd; }
  var slid = Array.prototype.map.call(box.querySelectorAll('.tw'), function (t) { return t.scrollLeft; });
  box.innerHTML = html;
  box.painted = html;
  Array.prototype.forEach.call(box.querySelectorAll('.tw'), function (t, i) { if (slid[i]) t.scrollLeft = slid[i]; });
  var again = key ? box.querySelector(key) : null;
  if (again) {
    again.focus();
    if (from !== null && again.setSelectionRange) again.setSelectionRange(from, to);
  }
  return true;
}
/* A button whose answer is on its way takes no second press. aria-disabled
   and not disabled, which takes the focus off the button in the browser and
   drops it at the top of the page. */
function busy(b, on) { if (b) b.setAttribute('aria-disabled', String(!!on)); }
document.addEventListener('click', function (e) {
  if (e.target.closest && e.target.closest('[aria-disabled="true"]')) { e.preventDefault(); e.stopPropagation(); }
}, true);
function none(words) { return '<p class="dim">' + esc(words) + '</p>'; }

/* --------------------------------------------------------------- popups -- */
/* One dialog element in index.html, filled for each popup, so Escape, the
   focus and the page under it are the browser's to keep. */
function popup(title, html, cls) {
  var d = el('box');
  d.className = 'sheet' + (cls ? ' ' + cls : '');
  d.innerHTML = '<div class="row"><h2 class="grow" id="boxhead">' + esc(title) + '</h2>' +
    '<button class="x" type="button" data-close aria-label="Close">&#x2715;</button></div>' + html;
  each(d, '[data-close]', function (b) { b.onclick = shut; });
  d.onclose = function () { d.innerHTML = ''; };
  if (!d.open) d.showModal();
  return d;
}
function shut() { var d = el('box'); if (d.open) d.close(); }
function popupOpen() { var d = el('box'); return !!(d && d.open); }
/* A popup that asks for something. o: title, sub (a line under it), body
   (its fields), go (the button), bad (a red button), send: returns the
   promise of the words to say, or a string saying what is missing. done runs
   once it is in, before the words. */
function ask(o) {
  popup(o.title, (o.sub ? '<p class="dim">' + esc(o.sub) + '</p>' : '') + (o.body || '') +
    '<p class="said bad" id="boxsaid" role="alert"></p>' +
    '<div class="row"><span class="grow"></span><button class="btn" type="button" data-close>Cancel</button>' +
    '<button class="btn ' + (o.bad ? 'bad' : 'main') + '" type="button" id="boxgo">' + esc(o.go) + '</button></div>');
  var go = el('boxgo'), said = el('boxsaid');
  go.onclick = function () {
    said.textContent = '';
    var p = o.send();
    if (typeof p === 'string') { said.textContent = p; return; }
    busy(go, true);
    p.then(function (words) {
      shut();
      if (o.done) o.done(words);
      announce(words);
      // A row that went with its action took the focus with it.
      var h = el('page') && el('page').querySelector('h1');
      if (h && (!document.activeElement || document.activeElement === document.body)) h.focus();
    }, function (e) {
      busy(go, false);
      said.textContent = (e && e.message) || 'The site did not take that.';
    });
  };
  each(el('box'), 'input', function (i) {
    i.onkeydown = function (e) { if (e.key === 'Enter' && go.getAttribute('aria-disabled') !== 'true') { e.preventDefault(); go.onclick(); } };
  });
  var first = el('box').querySelector('.in');
  if (first) first.focus();
}
function field(id, name, html) { return '<label class="lbl" for="' + id + '">' + esc(name) + '</label>' + html; }

/* ------------------------------------------------------------- sign in -- */
el('go').onclick = signIn;
el('pw').onkeydown = function (e) { if (e.key === 'Enter') signIn(); };

function signIn() {
  var pw = el('pw').value;
  el('err').textContent = '';
  api('/api/login', {
    method:'POST', headers:{'Content-Type':'application/json'},
    body: JSON.stringify({ password: pw })
  }).then(function (r) {
    if (r.ok) return start();
    /* A wrong password is "Not that one."; anything else is the site's own
       reason (#4187). The 429 says how long to wait, and every try during
       that wait makes it longer, so it must not read as "guess again". */
    return r.json().catch(function () { return {}; }).then(function (j) {
      el('err').textContent = r.status === 401 ? 'Not that one.' : whyWords(r.status, j);
    });
  }).catch(function () { el('err').textContent = 'Could not reach the server.'; });
}
/* The bar at the top: who is signed in, and Sign out. */
function account(name) {
  var box = el('navAccount');
  if (!box || !name) return;
  box.innerHTML = '<span class="nav-face" aria-hidden="true">' + esc(String(name).trim().charAt(0).toUpperCase()) + '</span>' +
    '<span class="nav-name">' + esc(name) + '</span>' +
    '<button class="nav-sign-out" id="navOut" type="button">Sign out</button>';
  el('navOut').onclick = signOut;
}
function signOut() {
  api('/api/logout', { method:'POST' }).then(function () { location.href = '/'; },
    function () { announce('Not signed out: ' + whyWords(0) + '.'); });
}
/* The menu button of the narrow bar, home.js's way. */
(function menu() {
  var burger = el('burger'), nav = el('nav');
  if (!burger || !nav || !window.matchMedia) return;
  function fold() {
    var narrow = window.matchMedia('(max-width:85em)').matches;
    nav.hidden = narrow;
    burger.setAttribute('aria-expanded', 'false');
    burger.setAttribute('aria-label', 'Open menu');
  }
  burger.onclick = function () {
    nav.hidden = !nav.hidden;
    burger.setAttribute('aria-expanded', String(!nav.hidden));
    burger.setAttribute('aria-label', nav.hidden ? 'Open menu' : 'Close menu');
  };
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && burger.getAttribute('aria-expanded') === 'true') { fold(); burger.focus(); }
  });
  window.matchMedia('(max-width:85em)').addEventListener('change', fold);
  fold();
})();

/* --------------------------------------------------------------- route -- */
function keyFor(pathname) {
  var clean = String(pathname || '/').replace(/\/+$/, '').toLowerCase() || '/';
  return ROUTES[clean] || 'home';
}

function go(key, push, still) {
  if (!maySee(key)) key = 'home';
  S.at = key;
  if (push !== false && PATHS[key]) history.pushState({}, '', PATHS[key]);
  document.title = key === 'home' ? 'Thornswood' : label(key) + ' · Thornswood';
  draw();
  if (window.scrollTo) window.scrollTo(0, 0);
  /* A page change is said by moving focus to the new page's heading, which
     a screen reader reads out, and which puts the next Tab at the top of the
     new page rather than back in the sidebar (#5033). Not on the first draw
     after sign in: nothing changed there, the page simply opened. */
  if (!still) {
    var h = el('page').querySelector('h1');
    if (h) h.focus();
  }
}

window.onpopstate = function () { if (inHub()) go(keyFor(location.pathname), false); };

document.addEventListener('click', function (e) {
  var a = e.target.closest ? e.target.closest('a') : null;
  if (!a || a.target === '_blank' || e.metaKey || e.ctrlKey || e.shiftKey) return;
  var href = a.getAttribute('href') || '';
  /* The skip link (#4368). In the page, not by the address: a #main there
     is a popstate, which go() takes as a page change and draws again. So
     focus goes where a tab change puts it, the page's heading, which a
     screen reader reads out, or the gate's while the gate is what is open,
     and to main itself on a page that has none. */
  if (href === '#main') {
    e.preventDefault();
    var h = el('page').querySelector('h1') || (el('gate').style.display !== 'none' && el('gatehead'));
    (h || document.querySelector('main')).focus();
    return;
  }
  if (!/^\//.test(href) || /^\/(file|up|api|auth)\//.test(href)) return;
  var clean = href.split('?')[0].replace(/\/+$/, '').toLowerCase() || '/';
  if (!ROUTES[clean] || !inHub()) return;
  e.preventDefault();
  go(ROUTES[clean]);
});

/* ---------------------------------------------------------------- boot -- */
function start() {
  /* Signed out (401), or signed in but not let into the hub (403): the gate,
     to sign in. Any other answer, or one that is not JSON, is the site not
     answering as it should (a restart, a proxy error), and showing the gate
     for that told a signed in member to sign in again (#4187). */
  api('/api/all').then(function (r) {
    if (r.status === 401 || r.status === 403) { showGate(); return; }
    if (!r.ok) { unreachable(whyWords(r.status)); return; }
    return r.json().then(opened, function () { unreachable('its answer could not be read'); });
  }, function () { unreachable(whyWords(0)); });
}
/* What /api/all said, and whether any of it is new. */
function take(d) {
  S.me = d.me || S.me; S.level = d.level || {};
  S.inbox = d.inbox || []; S.linked = d.linked || []; S.sessions = d.sessions || [];
  S.records = d.records || { bans: {}, notes: {} };
  if (d.invite) S.invite = d.invite;
  var last = {};
  S.sessions.forEach(function (s) {
    s.chars = sessionNames(s, S.records.names || {}).join(', ');
    if (!last[s.who] || sessionAt(s) > sessionAt(last[s.who])) last[s.who] = s;
  });
  S.sessions.forEach(function (s) { s.newest = last[s.who] === s; });
  var now = JSON.stringify([S.me, S.level, S.inbox, S.linked, S.sessions, S.records]);
  var fresh = now !== S.was;
  S.was = now;
  return fresh;
}
function opened(d) {
  take(d);
  if (!inHub()) { noRole(S.me.name); return; }
  el('gate').style.display = 'none';
  el('shell').style.display = 'grid';
  chrome();
  go(keyFor(location.pathname), false, true);
  // A sign in that did not finish, said on the page if the hub opened
  // signed in anyway (#4406, SIGNIN_SAID below).
  if (SIGNIN_SAID) announce(SIGNIN_SAID);
}

/* Fetches /api/all again, and says whether anything in it changed. A failure
   is the caller's to say: an answer that is not ok (signed out, the site
   down) or a body that is not JSON rejects, and nothing in S changes, so the
   page never shows stale lists as if they were fresh (#2736). */
function refresh() {
  return api('/api/all').then(function (r) {
    if (!r.ok) throw new Error('the site answered ' + r.status);
    return r.json();
  }).then(take);
}

/* THE PAGES KEEP THEMSELVES UP TO DATE (round seven): twice a minute, while
   the tab is looked at, whatever page is open is asked for again. Live and
   Gold and trades ask on clocks of their own. A list that could not be read
   again stays as it was, and that is said once. */
var KEEP_UP_MS = 30000;
var keepUpFailed = false;
function keepUp() {
  if (document.hidden || !inHub()) return;
  if (S.at === 'uploads') loadGalleryStaff();
  if (S.at === 'economy') loadEconomy();
  if (S.at === 'roadmap') loadRoadmap();
  if (S.at === 'home') loadCounts();
  if (S.at === 'live' || S.at === 'ledger') return;
  refresh().then(function () {
    keepUpFailed = false;
    if (!inHub()) { location.reload(); return; }
    fill();
  }, function (e) {
    if (!keepUpFailed) announce('Not updating: ' + ((e && e.message) || 'no answer from the site') + '.');
    keepUpFailed = true;
  });
}
setInterval(keepUp, KEEP_UP_MS);

function chrome() {
  var out = '';
  GROUPS.forEach(function (g) {
    var keys = g.keys.filter(maySee);
    if (!keys.length) return;
    if (g.label) out += '<div class="grp">' + esc(g.label) + '</div>';
    keys.forEach(function (k) {
      out += '<a class="tab" data-k="' + k + '" href="' + PATHS[k] + '">' + esc(label(k)) + levelTag(k) + '</a>';
    });
  });
  el('tabs').innerHTML = out;

  account(S.me.name || (S.me.admin ? 'admin' : 'staff'));
  el('whoami').innerHTML =
    '<span>Signed in as <b>' + esc(S.me.name || (S.me.admin ? 'admin' : 'staff')) + '</b></span>' +
    '<span class="faint">' + (S.me.admin ? 'admin' : 'staff') + '</span>' +
    '<div class="row">' +
      (S.invite ? '<a class="btn small" href="' + esc(S.invite) + '" target="_blank" rel="noopener">Thornswood Discord</a>' : '') +
      '<button class="out" id="out">sign out</button>' +
    '</div>';
  el('out').onclick = signOut;
}

/* What draws each page, and what puts its rows in again. */
function draw() {
  Array.prototype.forEach.call(el('tabs').querySelectorAll('a.tab'), function (a) {
    var here = a.dataset.k === S.at;
    a.className = 'tab' + (here ? ' on' : '');
    // Said as well as coloured (#5033).
    if (here) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  });
  if (S.at === 'home')     return drawHome();
  if (S.at === 'uploads')  return drawUploads();
  if (S.at === 'inbox')    return drawInbox();
  if (S.at === 'linked')   return drawLinked();
  if (S.at === 'sessions') return drawSessions();
  if (S.at === 'economy')  return drawEconomy();
  if (S.at === 'ledger')   return drawLedger();
  if (S.at === 'live')     return drawLive();
  if (S.at === 'roadmap')  return drawRoadmap();
}
function fill() {
  if (S.at === 'home')     return fillHome();
  if (S.at === 'inbox')    return fillInbox();
  if (S.at === 'linked')   return fillLinked();
  if (S.at === 'sessions') return fillSessions();
}

/* ---------------------------------------------------------------- home -- */
/* The counts on Home that are not in /api/all, asked for on their own. */
var COUNTS = {};
function loadCounts() {
  var got = function (k) { return function (n) { COUNTS[k] = n; if (S.at === 'home') fillHome(); }; };
  // A count that cannot be read is left off its tile; the page itself says why.
  var gone = function (k) { return function () { delete COUNTS[k]; if (S.at === 'home') fillHome(); }; };
  if (S.me.dev || S.me.admin) readJson('/api/gallery/pending').then(function (d) { return (d.pending || []).length; }).then(got('uploads'), gone('uploads'));
  if (maySee('ledger')) readJson('/api/ledger?server=main&q=&flagged=1').then(function (d) {
    return (d.rows || []).length + (d.more ? '+' : '');
  }).then(got('ledger'), gone('ledger'));
  if (maySee('roadmap')) readJson('/api/roadmap').then(function (d) { return d.list.now.length; }).then(got('roadmap'), gone('roadmap'));
  if (maySee('live')) readJson('/api/staff/live?server=main&log=-1').then(function (d) { return (d.people || []).length; }).then(got('live'), gone('live'));
}
function countFor(k) {
  if (k === 'uploads') return COUNTS.uploads === undefined ? '' : COUNTS.uploads ? COUNTS.uploads + ' waiting' : 'nothing waiting';
  if (k === 'live')    return COUNTS.live === undefined ? '' : COUNTS.live + ' in the world';
  if (k === 'ledger')  return COUNTS.ledger === undefined ? '' : COUNTS.ledger + ' flagged';
  if (k === 'roadmap') return COUNTS.roadmap === undefined ? '' : COUNTS.roadmap + ' being worked on';
  if (k === 'economy') return 'per hold, ' + EFIND.span + ' days';
  if (k === 'linked')  return number(S.linked.length) + ' linked';
  if (k === 'inbox') {
    var open = S.inbox.filter(inboxOpen).length;
    return open ? open + ' waiting' : 'nothing waiting';
  }
  if (k === 'sessions') return number(sessionTotals(S.sessions).n) + ' in the last seven days';
  return '';
}
function card(k) {
  if (!maySee(k)) return '';
  return '<a class="tile" href="' + PATHS[k] + '"><b>' + esc(label(k)) + ' ' + levelTag(k) + '</b>' +
    '<span class="num">' + esc(countFor(k)) + '</span></a>';
}
function drawHome() {
  el('page').innerHTML = '<h1 tabindex="-1">Hub</h1><div class="hcards" id="hcards"></div>';
  fillHome();
  loadCounts();
}
function fillHome() {
  paint('hcards', GROUPS[1].keys.map(card).join(''));
}

/* ------------------------------------------------------ linked accounts -- */
/*
  One row an account, what staff did about it beside its name, and Details
  under it for its Discord id, every note and each character. The game and
  this page do the same acts: a note, an account ban (/banaccount), one
  character's ban (/ban), a PK (/pk) and, for an admin, Undo PK (/unpk).
*/
var LKFIND = { q: '', open: {} };
var LK_HEADS = [['Name'], ['Roles'], ['Characters'], ['First linked'], ['Last played'], ['']];
function drawLinked() {
  el('page').innerHTML = head() +
    '<div class="row">' + finder('lkfind', 'Find', LKFIND.q) + orderControl('linked') + '<span class="dim" id="lkcount"></span></div>' +
    '<div id="linkedlist"></div>';
  el('lkfind').oninput = function () { LKFIND.q = this.value; fillLinked(); };
  wireOrder('linked', fillLinked);
  fillLinked();
}
function linkedMatches(u, rec, q) {
  if (!q) return true;
  return [u.name, u.handle, u.id, (u.roles || []).join(' '), (u.profiles || []).join(' '),
          (u.profiles || []).map(function (p) { return charName(p, rec); }).join(' '),
          ((rec.notes || {})[String(u.id)] || []).map(function (n) { return n.text; }).join(' ')
         ].join(' ').toLowerCase().indexOf(q.toLowerCase()) >= 0;
}
function fillLinked() {
  var rec = S.records || {};
  var list = dateOrder(S.linked, 'linked', function (u) { return u.played || u.seen; })
    .filter(function (u) { return linkedMatches(u, rec, LKFIND.q.trim()); });
  if (el('lkcount')) el('lkcount').textContent = list.length === S.linked.length ? number(list.length) + ' linked'
    : number(list.length) + ' of ' + number(S.linked.length);
  var out = list.length ? table(LK_HEADS, list.map(function (u) { return linkedRow(u, rec); }).join(''))
    : none(S.linked.length ? 'Nobody matches' : 'Nobody has linked');
  var loose = looseBans(rec, Date.now(), S.linked);
  if (loose) out += '<h2>Banned characters, not linked</h2>' + loose;
  var dead = deadList(rec);
  if (dead) out += '<h2>Dead for good</h2>' + dead;
  if (paint('linkedlist', out)) wireLinked();
}
/* When a ban ends, in words. */
function banUntil(b) {
  return Number(b && b.until) > 0 ? 'until ' + when(b.until) : 'for good';
}
/* Who did it, from where and when, after a record. */
function byLine(r) {
  return ' <span class="dim">' + esc(r.by || 'staff') + (r.from ? ', from ' + esc(r.from) : '') +
    (r.at ? ', ' + esc(when(r.at)) : '') + '</span>';
}
/* A character's name, from the game server's roster or the record, or ''. */
function charName(pid, rec) {
  rec = rec || {};
  var n = (rec.names || {})[String(pid)];
  if (n) return n;
  var pk = (rec.pk || {})[String(pid)];
  if (pk && pk.name) return pk.name;
  var b = (rec.bans || {})['p:' + pid];
  return (b && b.name) || '';
}

/* The marks beside an account's name: its ban, and each character's ban or
   PK. */
function linkedPills(u, rec) {
  var b = (rec.bans || {})[String(u.id)];
  var out = b && b.active ? ' <span class="pill bug">Banned ' + esc(banUntil(b)) + '</span>' : '';
  (u.profiles || []).forEach(function (pid) {
    var pk = (rec.pk || {})[String(pid)], cb = (rec.bans || {})['p:' + pid];
    var name = esc(charName(pid, rec) || 'profile ' + pid);
    if (pk && !pk.undone) out += ' <span class="pill bug">PK: ' + name + '</span>';
    else if (cb && cb.active) out += ' <span class="pill bug">' + name + ' banned ' + esc(banUntil(cb)) + '</span>';
  });
  return out;
}
/* A button on an account, or on one of its characters. The act and who it is
   for are on it, so the same button is found again once the list is drawn. */
function actButton(act, words, id, pid, name, bad) {
  return '<button class="btn small' + (bad ? ' bad' : '') + '" data-act="' + act + '" data-id="' + esc(id) + '"' +
    (pid ? ' data-pid="' + esc(pid) + '"' : '') + ' aria-label="' + esc(words + ': ' + name) + '">' + esc(words) + '</button>';
}
function linkedRow(u, rec) {
  var id = String(u.id || ''), name = u.name || u.handle || id;
  var b = (rec.bans || {})[id];
  var notes = (rec.notes || {})[id] || [];
  var open = !!LKFIND.open[id];
  return '<tr>' +
    cell('Name', '<b>' + esc(name) + '</b>' + (id && id !== name ? '<div class="faint">' + esc(id) + '</div>' : '') + linkedPills(u, rec) +
      (notes.length ? '<div class="dim">' + esc(notes[0].text || '') + '</div>' : '')) +
    cell('Roles', esc((u.roles || []).join(', '))) +
    cell('Characters', (u.profiles || []).map(function (p) { return esc(charName(p, rec) || 'profile ' + p); }).join(', ')) +
    cell('First linked', esc(dayOf(u.first))) +
    cell('Last played', esc(when(u.played) || 'never')) +
    cell('', '<div class="acts">' + actButton('note', 'Note', id, '', name) +
      (b && b.active ? actButton('unban', 'Unban', id, '', name) : actButton('ban', 'Ban', id, '', name, true)) +
      '<button class="btn small" data-open="' + esc(id) + '" aria-expanded="' + open + '" aria-label="Details: ' + esc(name) + '">Details</button></div>') +
    '</tr>' +
    (open ? '<tr class="more"><td colspan="6">' + linkedNotes(u, rec) + '</td></tr>' : '');
}
/* One character under an account (#1010): its name and profile, whether it
   is banned or dead for good, what was undone, and its buttons. */
function charLine(pid, rec, id) {
  rec = rec || {};
  var name = charName(pid, rec) || 'Unnamed character';
  var pk = (rec.pk || {})[String(pid)];
  var b = (rec.bans || {})['p:' + pid];
  var out = '<div class="char"><b>' + esc(name) + '</b> <span class="faint">profile ' + esc(pid) + '</span> ';
  if (pk && !pk.undone) {
    out += '<span class="pill bug">Dead for good (PK)</span> ' + esc(pk.why || '') + byLine(pk);
  } else if (b && b.active) {
    out += '<span class="pill bug">Character banned ' + esc(banUntil(b)) + '</span> ' + esc(b.why || '') + byLine(b);
  } else if (b) {
    out += '<span class="dim">Character ban ended ' + esc(when(b.until)) + ': ' + esc(b.why || '') + '</span>';
  }
  if (id) {
    out += ' <span class="acts">' + (pk && !pk.undone
      ? (S.me.admin ? actButton('unpk', 'Undo PK', id, pid, name) : '')
      : (b && b.active ? actButton('unban', 'Unban character', id, pid, name) : actButton('ban', 'Ban character', id, pid, name, true)) +
        actButton('pk', 'PK', id, pid, name, true)) + '</span>';
  }
  // Every PK that was undone stays on the record, with the undo beside it.
  var past = pk ? (pk.history || []).concat(pk.undone ? [pk] : []) : [];
  return out + past.map(function (h) {
    return '<div class="dim past">PK ' + esc(h.why || '') + byLine(h) + (h.undone
      ? ', undone: ' + esc(h.undone.why || '') + byLine(h.undone) : '') + '</div>';
  }).join('') + '</div>';
}
/* The other accounts that played from one of this account's PCs in the
   last 30 days (pcs.js, #6278), by name. */
function pcLine(u) {
  var others = (u && u.sharesPc) || [];
  if (!others.length) return '';
  var names = others.map(function (id) {
    var o = (S.linked || []).filter(function (x) { return String(x.id) === String(id); })[0];
    return esc((o && (o.name || o.handle)) || 'not linked now') + ' (<code>' + esc(id) + '</code>)';
  });
  return '<div><span class="lbl">Same PC, last 30 days</span> ' + names.join(', ') + '</div>';
}
/* Everything under one account's Details (#412, #1010). */
function linkedNotes(u, rec) {
  rec = rec || { bans: {}, notes: {} };
  var id = String(u && u.id || '');
  var b = (rec.bans || {})[id];
  var out = '<div class="notes"><div><span class="lbl">Discord id</span> <code>' + esc(id) + '</code></div>';
  if (b && b.active) {
    out += '<div><span class="pill bug">Account banned ' + esc(banUntil(b)) + '</span> ' + esc(b.why || '') + byLine(b) + '</div>';
  } else if (b) {
    out += '<div class="dim">Account ban ended ' + esc(when(b.until)) + ': ' + esc(b.why || '') + byLine(b) + '</div>';
  }
  ((u && u.profiles) || []).forEach(function (pid) { out += charLine(pid, rec, id); });
  out += pcLine(u);
  ((rec.notes || {})[id] || []).forEach(function (n) {
    out += '<div class="note"><span class="lbl">Note</span> ' + esc(n.text || '') + byLine(n) + '</div>';
  });
  return out + '</div>';
}
/* Bans held against a profile no linked account holds (made in the game). */
function looseBans(rec, now, linked) {
  var bans = (rec || {}).bans || {};
  var held = {};
  (linked || []).forEach(function (u) { ((u && u.profiles) || []).forEach(function (n) { held[String(n)] = true; }); });
  var rows = '';
  Object.keys(bans).forEach(function (k) {
    var b = bans[k];
    if (k.indexOf('p:') !== 0 || !b || !b.active || held[k.slice(2)]) return;
    rows += '<tr>' + cell('Character', esc(b.name || 'Unnamed character') + ' <span class="faint">profile ' + esc(k.slice(2)) + '</span>') +
      cell('Banned', esc(banUntil(b))) + cell('Why', esc(b.why || '')) + cell('By', byLine(b)) + '</tr>';
  });
  return rows && table([['Character'], ['Banned'], ['Why'], ['By']], rows);
}
/* Every character dead for good, newest first, so staff can find them for an event. */
function deadList(rec) {
  var pk = (rec || {}).pk || {};
  var keys = Object.keys(pk).filter(function (k) { return pk[k] && !pk[k].undone; })
    .sort(function (a, b) { return (Number(pk[b].at) || 0) - (Number(pk[a].at) || 0); });
  return keys.length ? table([['Character'], ['Discord id'], ['Why'], ['By']], keys.map(function (k) {
    var r = pk[k];
    return '<tr>' + cell('Character', esc(charName(k, rec) || 'Unnamed character') + ' <span class="faint">profile ' + esc(k) + '</span>') +
      cell('Discord id', r.account ? '<code>' + esc(r.account) + '</code>' : '') +
      cell('Why', esc(r.why || '')) + cell('By', byLine(r)) + '</tr>';
  }).join('')) : '';
}
/* How long a ban lasts, staff's choice, for good included. A select's
   options are the whole list, so there is no length to type. */
var BAN_LENGTHS = [['30', '30 minutes'], ['120', '2 hours'], ['1440', '1 day'], ['4320', '3 days'],
                   ['10080', '7 days'], ['43200', '30 days'], ['0', 'For good']];
function wireLinked() {
  var page = el('linkedlist');
  each(page, '[data-open]', function (b) {
    b.onclick = function () {
      var id = b.dataset.open;
      if (LKFIND.open[id]) delete LKFIND.open[id]; else LKFIND.open[id] = true;
      fillLinked();
    };
  });
  each(page, 'button[data-act]', function (b) {
    b.onclick = function () { staffAsk(b.dataset.act, b.dataset.id, b.dataset.pid || ''); };
  });
}
/* The popup for one act on one account, or on one of its characters. */
function staffAsk(act, id, pid) {
  var acct = S.linked.filter(function (u) { return String(u && u.id) === id; })[0] || {};
  var who = pid ? charName(pid, S.records) || 'profile ' + pid : acct.name || acct.handle || 'Discord ' + id;
  var body = { id: id };
  if (pid) body.profileId = Number(pid);
  var why = field('boxwhy', 'Why', '<input class="in" id="boxwhy" autocomplete="off">');
  var o = {
    note:  { title: 'Note on ' + who, go: 'Save', said: 'Note added for ' + who + '.',
             body: '<textarea class="in" id="boxtext" aria-label="A note for staff" placeholder="A note for staff"></textarea>' },
    ban:   { title: 'Ban ' + who, go: 'Ban', bad: true, said: 'Banned ' + who + '.',
             body: '<div class="form">' + field('boxlen', 'Length', picker('boxlen', 'Length', BAN_LENGTHS, '1440')) + why + '</div>' },
    unban: { title: 'Unban ' + who + '?', go: 'Unban', said: 'Ban lifted for ' + who + '.' },
    pk:    { title: 'PK ' + who, sub: 'Dead for good.', go: 'PK', bad: true, said: 'PK done for ' + who + '.', body: '<div class="form">' + why + '</div>' },
    unpk:  { title: 'Undo the PK of ' + who, go: 'Undo PK', said: 'PK undone for ' + who + '.', body: '<div class="form">' + why + '</div>' }
  }[act];
  if (!o) return;
  o.send = function () {
    if (act === 'note') {
      body.text = el('boxtext').value;
      if (!body.text.trim()) return 'Write the note.';
    }
    if (act === 'ban') {
      // Whole minutes, or 0 for good; anything else is not sent (#5512).
      var length = el('boxlen') && el('boxlen').value;
      if (typeof length !== 'string' || !/^(0|[1-9][0-9]*)$/.test(length)) return 'Choose a length.';
      body.minutes = Number(length);
    }
    if (el('boxwhy')) {
      body.why = el('boxwhy').value;
      if (!body.why.trim()) return 'Say why.';
    }
    return send('/api/staff/' + act, body).then(function () {
      /* Two steps, and each says its own failure (#2736): the act itself,
         and reading the lists again. A failure in the second must not say
         the act was not done. */
      return refresh().then(function () { return o.said; }, function (e) {
        return o.said + ' The list could not be read again (' + ((e && e.message) || 'no answer from the site') + ').';
      });
    });
  };
  o.done = function () { fillLinked(); linkedFocus(act, id, pid); };
  ask(o);
}
/* The button this action was pressed on, drawn again: the same act on the
   same account or character, or another of its buttons when that act is gone
   (a lifted ban, a PK), or the page's heading (#4421). */
function linkedFocus(act, id, pid) {
  var page = el('page');
  if (!page) return;
  var mine = Array.prototype.slice.call(page.querySelectorAll('button[data-act]')).filter(function (b) {
    return b.getAttribute('data-id') === id && (b.getAttribute('data-pid') || '') === pid;
  });
  var hit = mine.filter(function (b) { return b.getAttribute('data-act') === act; })[0] || mine[1] || mine[0] ||
            page.querySelector('h1');
  if (hit) hit.focus();
}

/* ------------------------------------------------------- play sessions -- */
/*
  Every session, newest first, one row each: who, as whom, on which build,
  where they got to, when and for how long, and its logs behind a button.
  The launcher sends both ends, so a row appears as somebody starts and fills
  in when they stop.
*/
function forMins(m) {
  var n = Math.floor(Number(m) || 0);
  if (n < 1) return 'under a minute';
  return n < 60 ? n + ' min' : Math.floor(n / 60) + ' h ' + (n % 60) + ' min';
}
function sessionAt(s) { return s.start || s.end || 0; }
/* No end means the game has not closed, or the closing word never reached
   the site. It is said to be playing only while that is likely: the
   person's newest session, begun within the last day. */
function sessionOpen(s) { return !s.end; }
function sessionPlaying(s) {
  return sessionOpen(s) && s.newest !== false && !!s.start && Date.now() - s.start < 86400000;
}
/* How long a session was, in minutes: so far, for one still going, and none
   for one whose end was never sent. */
function sessionMins(s) { return sessionPlaying(s) ? (Date.now() - s.start) / 60000 : Number(s.minutes) || 0; }
/* What the last seven days hold: Home's tile, and the line on the page. */
function sessionTotals(list) {
  var week = Date.now() - 7 * 86400000, who = {}, out = { n: 0, mins: 0, people: 0 };
  list.forEach(function (s) {
    if (sessionAt(s) < week) return;
    out.n++;
    out.mins += sessionMins(s);
    if (!who[s.who]) { who[s.who] = true; out.people++; }
  });
  return out;
}
/* A session's logs are not fetched with the page. Most are never opened and
   a log set is up to a megabyte, so the page would carry tens of megabytes
   nobody reads. */
function bytesFor(n) {
  var b = Number(n) || 0;
  if (b < 1024) return b + ' B';
  if (b < 1024 * 1024) return (b / 1024).toFixed(1) + ' KB';
  return (b / (1024 * 1024)).toFixed(1) + ' MB';
}

/* Straight to a file on the person's machine, made in the browser out of
   what it already has. No round trip, and it works for the server slice too,
   which was never a file anywhere. */
function downloadBlob(name, blob) {
  var a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  setTimeout(function () { URL.revokeObjectURL(a.href); document.body.removeChild(a); }, 0);
}


/* --------------------------------------------------- download all (zip) -- */
/*
  Every file under one session in one download, asked for by Patrick on
  5 October: a crash report meant pressing Download nine times and getting
  nine loose files with the session's first eight characters in front of each.

  The zip is made here in the browser, out of the same text the page shows,
  so the site sends nothing new and a log reads the same in the zip as it does
  on the page. The files are stored, not compressed: a session's logs are
  capped at about a megabyte on the server, so compressing would save a
  moment and cost a library or an asynchronous stream on every browser.

  Inside is one folder named like the zip, so opening it does not scatter a
  dozen files across somebody's Downloads folder.
*/

/* CRC-32 as zip wants it (the IEEE polynomial, reflected). */
function crc32(bytes) {
  var table = [];
  for (var n = 0; n < 256; n++) {
    var c = n;
    for (var k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
    table[n] = c >>> 0;
  }
  var crc = 0xFFFFFFFF;
  for (var i = 0; i < bytes.length; i++) crc = table[(crc ^ bytes[i]) & 0xFF] ^ (crc >>> 8);
  return (crc ^ 0xFFFFFFFF) >>> 0;
}

/* A moment as the two 16-bit MS-DOS fields a zip entry carries, in the
   viewer's own time, which is what an unzipped file shows. Zip cannot say
   anything before 1980 or after 2107, and a bad time becomes now. */
function dosStamp(ms) {
  var t = new Date(Number(ms));
  if (isNaN(t.getTime())) t = new Date();
  var y = Math.min(2107, Math.max(1980, t.getFullYear()));
  return {
    time: (t.getHours() << 11) | (t.getMinutes() << 5) | (t.getSeconds() >> 1),
    date: ((y - 1980) << 9) | ((t.getMonth() + 1) << 5) | t.getDate()
  };
}

/* A zip of text files, each [{ name, text }] stored as UTF-8 with its name
   marked UTF-8 (general purpose bit 11) so a name outside ASCII survives.
   Returns the bytes. */
function zipStore(files, when) {
  var enc = new TextEncoder();
  var stamp = dosStamp(when);
  var parts = [];
  var central = [];
  var offset = 0;
  files.forEach(function (f) {
    var name = enc.encode(String(f.name));
    var data = enc.encode(String(f.text == null ? '' : f.text));
    var crc = crc32(data);

    var local = new Uint8Array(30 + name.length);
    var l = new DataView(local.buffer);
    l.setUint32(0, 0x04034b50, true);   // local file header
    l.setUint16(4, 20, true);           // version needed: 2.0
    l.setUint16(6, 0x0800, true);       // the name is UTF-8
    l.setUint16(8, 0, true);            // stored
    l.setUint16(10, stamp.time, true);
    l.setUint16(12, stamp.date, true);
    l.setUint32(14, crc, true);
    l.setUint32(18, data.length, true); // compressed size
    l.setUint32(22, data.length, true); // size
    l.setUint16(26, name.length, true);
    l.setUint16(28, 0, true);           // no extra field
    local.set(name, 30);

    var cd = new Uint8Array(46 + name.length);
    var c = new DataView(cd.buffer);
    c.setUint32(0, 0x02014b50, true);   // central directory header
    c.setUint16(4, 20, true);           // made by: 2.0
    c.setUint16(6, 20, true);           // version needed: 2.0
    c.setUint16(8, 0x0800, true);
    c.setUint16(10, 0, true);
    c.setUint16(12, stamp.time, true);
    c.setUint16(14, stamp.date, true);
    c.setUint32(16, crc, true);
    c.setUint32(20, data.length, true);
    c.setUint32(24, data.length, true);
    c.setUint16(28, name.length, true);
    c.setUint16(30, 0, true);           // extra
    c.setUint16(32, 0, true);           // comment
    c.setUint16(34, 0, true);           // disk
    c.setUint16(36, 1, true);           // internal attributes: text
    c.setUint32(38, 0, true);           // external attributes
    c.setUint32(42, offset, true);      // where its local header is
    cd.set(name, 46);

    parts.push(local, data);
    central.push(cd);
    offset += local.length + data.length;
  });

  var cdSize = 0;
  central.forEach(function (b) { cdSize += b.length; });
  var end = new Uint8Array(22);
  var e = new DataView(end.buffer);
  e.setUint32(0, 0x06054b50, true);     // end of central directory
  e.setUint16(8, files.length, true);   // entries on this disk
  e.setUint16(10, files.length, true);  // entries in all
  e.setUint32(12, cdSize, true);
  e.setUint32(16, offset, true);        // where the central directory starts

  var all = parts.concat(central, [end]);
  var total = 0;
  all.forEach(function (b) { total += b.length; });
  var out = new Uint8Array(total);
  var at = 0;
  all.forEach(function (b) { out.set(b, at); at += b.length; });
  return out;
}

/* The two files the page makes rather than receives, named the same wherever
   they are saved from. */
function serverLogName(d) {
  return 'server-' + (d && d.channel === 'dev' ? 'dev' : 'main') + '.log';
}
function chatFileName(row) {
  return 'chat-' + (row && row.profile ? row.profile : 'unknown') + '.txt';
}

/* One dated, named clock for session endpoints, chat and staff receipts.
   UTC also distinguishes the two occurrences of a local autumn hour. */
function sessionTime(at) {
  if (at == null || at === '') return 'unknown';
  var d = new Date(at);
  return isFinite(d.getTime()) ? d.toISOString().replace('T', ' ').replace(/\.\d{3}Z$/, ' UTC') : 'unknown';
}

/* What they said as plain text, so it reads in a text editor rather than as
   the page's markup, and still makes sense away from the page: whose, and
   when. */
function chatText(chat) {
  return (chat || []).map(function (l) {
    return sessionTime(l.at) +
      // A key or a panel sent it, nobody typed it (#2251).
      (l.kind === 'command' ? (l.via === 'press' ? '  [key press]' : '  [command]') : '') +
      (l.proven ? '' : '  [unproven]') +
      (l.mode ? '  [' + l.mode + ']' : '') +
      '  ' + (l.name || '(no name)') + ': ' + (l.text || '');
  }).join('\n');
}

/* Every file More details shows for one session, in the order it shows them:
   the logs from that machine, the game server's lines for the window, and
   what they said. */
function sessionFiles(d, row) {
  var files = [];
  var client = (d && d.client) || {};
  Object.keys(client).forEach(function (n) {
    files.push({ name: n, text: String(client[n]) });
  });
  var srv = ((d && d.server) || []).join('\n');
  if (srv) files.push({ name: serverLogName(d), text: srv });
  var chat = (d && d.chat) || [];
  if (chat.length) files.push({ name: chatFileName(row), text: chatText(chat) });
  return files;
}

/*
  Where the logs came from, as a file of its own in the zip, because the zip
  is the thing that gets passed on and the page is not.

  The checksums are the ones the site took when the logs arrived, over the
  same text that is in the zip, so a log from this zip can be checked against
  the copy on the server later. The server lines and the chat are cut from
  the game server's and the voice service's own logs at the moment of the
  download, so they carry none.
*/
function provenanceText(sid, d) {
  if (!d || !d.sent) return '';
  var lines = [
    'Session ' + sid,
    'Sent by Discord id ' + (d.sent.who || 'unknown') + ', taken off the signed ticket, not the upload',
    'Arrived ' + (d.sent.at ? new Date(d.sent.at).toISOString() : 'at an unknown time'),
    'Size ' + bytesFor(d.sent.bytes),
    d.sent.resent
      ? 'A further set was sent ' + d.sent.resent + ' time(s) and refused. These are the first.'
      : 'No further set was sent for this session.',
    d.keep ? 'Held on the server past the year.' : 'Ages out on the server after a year unless it is held.',
    '',
    'SHA-256 of each log from that machine, as the site stored it:'
  ];
  var sums = d.sent.sha256 || {};
  Object.keys(sums).forEach(function (n) { lines.push('  ' + sums[n] + '  ' + n); });
  lines.push('');
  lines.push('The server log and the chat were cut from the game server\'s and the voice');
  lines.push('service\'s own logs when this zip was made, so they have no checksum here.');
  return lines.join('\n') + '\n';
}

/* The name the zip and its folder share: the first eight characters of the
   session id, the character, and the day the session started. */
function sessionZipStem(sid, row) {
  var ms = row ? sessionAt(row) : 0;
  var day = 'undated';
  if (ms) {
    var t = new Date(ms);
    var two = function (v) { return (v < 10 ? '0' : '') + v; };
    day = t.getFullYear() + '-' + two(t.getMonth() + 1) + '-' + two(t.getDate());
  }
  var stem = String(sid).slice(0, 8) + '-' +
    (row && row.profile ? row.profile : 'no-character') + '-' + day;
  return stem.replace(/[^A-Za-z0-9._-]/g, '-');
}

/* One log on its own, named so two sessions' files are told apart. */
function downloadLog(name) {
  var file = sessionFiles(LOGAT.d, sessionOf(LOGAT.sid)).filter(function (f) { return f.name === name; })[0];
  if (!file) return logSay('Nothing to download for that log.', true);
  downloadBlob(LOGAT.sid.slice(0, 8) + '-' + name, new Blob([file.text], { type: 'text/plain;charset=utf-8' }));
  logSay('Downloaded ' + name + '.');
}
/* Every file of a session in one zip, from its row or from its popup, which
   each give their own way to say how it went. */
function downloadSessionZip(b, say) {
  var sid = b.dataset.zip, who = b.dataset.w;
  var row = sessionOf(sid);
  busy(b, true);
  readJson('/api/session-logs?session=' + encodeURIComponent(sid) + '&who=' + encodeURIComponent(who)).then(function (d) {
    var files = sessionFiles(d, row);
    if (!files.length) return say('Nothing to download for that session.', true);
    var prov = provenanceText(sid, d);
    if (prov) files.push({ name: 'provenance.txt', text: prov });
    var stem = sessionZipStem(sid, row);
    files.forEach(function (f) { f.name = stem + '/' + f.name; });
    var when = (d.sent && d.sent.at) || (row && (row.end || row.start)) || Date.now();
    downloadBlob(stem + '.zip', new Blob([zipStore(files, when)], { type: 'application/zip' }));
    say('Downloaded ' + files.length + ' files in ' + stem + '.zip.');
  }).catch(function (e) { say('Not downloaded: ' + ((e && e.message) || 'the logs could not be read') + '.', true); })
    .then(function () { busy(b, false); });
}
/*
  WHAT THE LAUNCHER SAID WAS WRONG as the session ended: its blockers and
  warnings, with the plugin, size and crc the server wanted, which the
  launcher's own window does not show, and the readiness checks that had not
  passed.
*/
function issuesHtml(row) {
  var out = '';
  var line = function (kind, words, text, d) {
    out += '<div><span class="pill ' + kind + '">' + words + '</span> ' + esc(text) + (d ? ' <span class="dim">' + esc(d) + '</span>' : '') + '</div>';
  };
  (row.issues || []).forEach(function (i) {
    var d = [];
    if (i.plugin) d.push(i.plugin);
    if (i.absent) d.push('not in Data');
    else if (i.plugin) d.push('not the server\'s file');
    if (i.wantSize) d.push('server wants ' + number(i.wantSize) + ' bytes');
    if (i.wantCrc) d.push('crc ' + (i.wantCrc >>> 0).toString(16));
    if (i.wantIndex) d.push('manifest index ' + i.wantIndex);
    line(i.blocking ? 'bug' : 'report', i.blocking ? 'blocker' : 'warning', i.text, d.join(', '));
  });
  (row.checks || []).forEach(function (c) { line('report', 'check', c.name, c.detail); });
  return out && '<div class="issues">' + out + '</div>';
}
/* A session's row by its id. */
function sessionOf(sid) {
  return S.sessions.filter(function (s) { return s.session === sid; })[0] || null;
}
/*
  Every character a session played, in the order first picked (#4643): the
  launcher sends them all at the end, since Change character brings the menu
  back without closing the game. A row from before that has its last one only.
  By name, or by profile number where the roster has none.
*/
function sessionNames(s, names) {
  var ids = Array.isArray(s.profiles) && s.profiles.length ? s.profiles.slice() : s.profile ? [s.profile] : [];
  if (s.profile && ids.indexOf(s.profile) < 0) ids.push(s.profile);
  return ids.map(function (id) { return names[String(id)] || 'profile ' + id; });
}
/* Where a session got to. A character is picked at the game's main menu, so
   one with no character never reached either world and says its launcher. */
function sessionWhere(s) {
  if (s.profile) return s.channel === 'dev' ? 'Dev' : 'Main';
  return s.channel === 'dev' ? 'Dev Launcher' : s.channel === 'main' ? 'Main Launcher' : 'Launcher';
}
/* #9556. The launcher reports an abnormal exit independently of the log
   upload. Only a crash file lets staff mark a snapshot as looked at. */
function sessionProblem(s) {
  if (s.why === 'crash' || s.exceptionExit || s.troubleFile === 'crash.log') return 'crash';
  if (s.troubleAt === 'warn') return 'warn';
  return s.troubleAt === 'bad' || s.trouble ? 'issue' : '';
}
function sessionEvidence(s) {
  return s.trouble || (sessionProblem(s) === 'crash' ? 'The launcher reported a crash.' : '');
}
function problemPill(s) {
  var problem = sessionProblem(s);
  if (problem === 'warn') return ' <span class="pill report">would not play</span>';
  return problem ? ' <span class="pill bug">' + problem + '</span>' : '';
}
function sessionPills(s, omitHeld) {
  return problemPill(s) +
    (s.troubleFile === 'crash.log' && s.looked ? ' <span class="pill help">looked at</span>' : '') +
    (!omitHeld && s.keep ? ' <span class="pill">held</span>' : '');
}
/* The same in words, on a line under the session: what went wrong, and who
   holds its logs past the year. */
function sessionTold(s) {
  var why = sessionEvidence(s);
  if (!why && !s.keep) return '';
  return '<tr class="more told"><td colspan="' + SESSION_HEADS.length + '" data-label="">' +
    (why ? sessionPills(s, true) + ' ' + esc(why) + ' ' : '') +
    (s.keep ? sessionPills({ keep: true }) + (s.keptBy ? ' by ' + esc(s.keptBy) : '') : '') + '</td></tr>';
}
var SESSION_HEADS = [['Character'], ['Build'], ['Where'], ['Started'], ['Stopped'], ['For', 'n'], ['']];
function sessionTable(rows) {
  return table(SESSION_HEADS, rows.map(function (s) {
    var who = s.name || s.who || '';
    var on = sessionPlaying(s);
    var told = sessionTold(s), name = esc(who + ', ' + whenUtc(sessionAt(s)));
    return '<tr' + (told ? ' class="tells"' : '') + '>' + cell('Character', esc(s.chars || '')) + cell('Build', esc(s.version || '')) +
      cell('Where', sessionWhere(s)) +
      cell('Started', esc(s.start ? whenUtc(s.start) : 'not sent')) +
      cell('Stopped', on ? '<span class="said">playing</span>' : sessionOpen(s) ? '<span class="dim">not sent</span>'
        : esc(whenUtc(s.end)) + (s.why === 'update' || s.why === 'crash' ? ' <span class="pill">' + esc(s.why) + '</span>' : '')) +
      cell('For', (on ? '<span class="said">' + esc(forMins((Date.now() - s.start) / 60000)) + '</span>'
        : sessionOpen(s) ? '' : esc(forMins(s.minutes))), 'n') +
      cell('', '<span class="acts"><button class="btn small" data-logs="' + esc(s.session) + '" data-w="' + esc(s.who) + '" aria-label="Logs: ' + name + '">Logs</button>' +
        '<button class="btn small" data-zip="' + esc(s.session) + '" data-w="' + esc(s.who) + '" aria-label="Download all: ' + name + '">Download all</button></span>') + '</tr>' + told;
  }).join(''));
}
/* What the page is filtered to, held outside the draw so it survives one, and
   for each person, by Discord id: whether staff opened or closed them, what
   is searched for in their sessions, and how many rows are drawn. */
var SESSIONS_SHOWN = 200;
var SFIND = { q: '', show: 'all', chan: 'all', sort: 'last', open: {}, mine: {}, most: {} };
var SESSION_SORT = [['last','Last played'],['most','Most played'],['count','Most sessions'],
  ['wrong','Most gone wrong'],['name','Name']];
var SESSION_SHOW = [['all','All'],['now','Playing now'],['any','With issues'],['bad','Crashed'],
  ['unlooked','Crashes not looked at'],['warn','Would not play'],['clean','Nothing wrong'],['open','No end sent'],['kept','Held']];
/* Does this session match what is being asked for? */
function sessionMatches(s, q, show, chan) {
  if (show === 'now'   && !sessionPlaying(s))     return false;
  var problem = sessionProblem(s);
  if (show === 'bad'   && problem !== 'crash') return false;
  if (show === 'warn'  && problem !== 'warn')  return false;
  if (show === 'any'   && !problem)            return false;
  if (show === 'clean' && problem)             return false;
  if (show === 'open'  && (sessionPlaying(s) || !sessionOpen(s))) return false;
  if (show === 'kept'  && !s.keep)                return false;
  if (show === 'unlooked' && !(s.troubleFile === 'crash.log' && !s.looked)) return false;
  if (chan === 'main' && !(s.profile && s.channel === 'main')) return false;
  if (chan === 'dev'  && !(s.profile && s.channel === 'dev'))  return false;
  if (chan === 'stuck' && s.profile)                           return false;
  if (q) {
    var hay = [
      s.session, s.name, s.who, s.chars, s.profile, (s.profiles || []).join(' '), s.version, s.channel,
      sessionEvidence(s), problem === 'crash' ? 'crash' : '', s.troubleLine, s.troubleFile,
      s.start ? whenUtc(s.start) + ' ' + sessionTime(s.start) : '',
      s.end ? whenUtc(s.end) + ' ' + sessionTime(s.end) : ''
    ].join(' ').toLowerCase();
    if (hay.indexOf(q.toLowerCase()) < 0) return false;
  }
  return true;
}
/* When a session was last heard from: now while they play, or its end, or its
   start where no end was sent. */
function sessionSeen(s) { return sessionPlaying(s) ? Infinity : s.end || s.start || 0; }
/*
  The sessions one entry a person, whoever was heard from last first. A person
  is a Discord account, under the name its newest session gave, so a changed
  name does not split them. rows is what the filters left, newest first, and
  the hours, the counts and last are of those; all is how many they have.
*/
function sessionPeople(rows) {
  var all = {}, by = {}, out = [];
  S.sessions.forEach(function (s) {
    var a = all[s.who] = all[s.who] || { n: 0, name: '' };
    a.n++;
    if (s.newest || !a.name) a.name = s.name || a.name;
  });
  rows.slice().sort(function (a, b) { return sessionAt(b) - sessionAt(a); }).forEach(function (s) {
    var p = by[s.who];
    if (!p) out.push(p = by[s.who] = { who: String(s.who || ''), name: all[s.who].name || s.who || 'no Discord account',
      all: all[s.who].n, rows: [], mins: 0, wrong: 0, last: s });
    p.rows.push(s);
    p.mins += sessionMins(s);
    if (sessionProblem(s)) p.wrong++;
    if (sessionSeen(s) > sessionSeen(p.last)) p.last = s;
  });
  var last = function (a, b) {
    var x = sessionSeen(a.last), y = sessionSeen(b.last);
    return x === y ? sessionAt(b.last) - sessionAt(a.last) : y > x ? 1 : -1;
  };
  var sorts = { most: function (a, b) { return b.mins - a.mins; }, count: function (a, b) { return b.rows.length - a.rows.length; },
    wrong: function (a, b) { return b.wrong - a.wrong; },
    name: function (a, b) { return a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }); } }[SFIND.sort];
  return out.sort(function (a, b) { return (sorts && sorts(a, b)) || last(a, b); });
}
/* What went wrong over a person's sessions, counted by the words each one's
   own mark says. */
function sessionWrongs(rows) {
  var crash = 0, issue = 0, warn = 0;
  rows.forEach(function (s) {
    var problem = sessionProblem(s);
    if (problem === 'crash') crash++;
    if (problem === 'issue') issue++;
    if (problem === 'warn') warn++;
  });
  return [crash && crash + (crash === 1 ? ' crash' : ' crashes'), issue && issue + (issue === 1 ? ' issue' : ' issues'),
    warn && warn + ' would not play'].filter(Boolean).join(', ');
}
/* One person: closed, when they last played, whether that session went wrong,
   and what they have in all; open, their sessions too. */
function sessionPerson(p, open) {
  var n = p.rows.length, s = p.last, wrongs = sessionWrongs(p.rows), out = '';
  var fact = function (name, html) { return '<span class="fact"><span class="lab">' + name + '</span> ' + html + '</span>'; };
  if (open) {
    var q = SFIND.mine[p.who] || '', most = SFIND.most[p.who] || SESSIONS_SHOWN;
    var rows = q.trim() ? p.rows.filter(function (x) { return sessionMatches(x, q.trim(), 'all', 'all'); }) : p.rows;
    // A search of their own once there is enough to search.
    if (n > 3) out += '<div class="row"><input type="search" class="in find" data-mine="' + esc(p.who) + '" aria-label="' +
      esc('Find in the sessions of ' + p.name) + '" placeholder="Find in these ' + number(n) + '" value="' + esc(q) + '">' +
      (rows.length < n ? '<span class="dim">' + number(rows.length) + ' of ' + number(n) + '</span>' : '') + '</div>';
    out += rows.length ? sessionTable(rows.slice(0, most)) : none('No sessions');
    if (rows.length > most) out += '<button class="btn" data-more="' + esc(p.who) + '">Show ' + Math.min(SESSIONS_SHOWN, rows.length - most) + ' more</button>';
    out = '<div class="pbody">' + out + '</div>';
  }
  return '<details class="person"' + (open ? ' open' : '') + '><summary data-person="' + esc(p.who) + '">' +
    '<span class="fact"><b>' + esc(p.name) + '</b> <span class="dim">' + esc(p.who) + '</span></span>' +
    fact('Last played', (sessionPlaying(s) ? '<span class="said">playing now</span>' : esc(whenUtc(s.end || s.start) || 'not sent')) + sessionPills(s)) +
    fact('Sessions', number(n) + (n < p.all ? ' of ' + number(p.all) : '') + (wrongs ? ', <span class="wrongs">' + wrongs + '</span>' : '')) +
    fact('Time played', esc(forMins(p.mins))) + '</summary>' + out + '</details>';
}
function drawSessions() {
  el('page').innerHTML = head() + '<div class="row">' +
    finder('sfind', 'Find sessions', SFIND.q) +
    picker('sshow', 'Show', SESSION_SHOW, SFIND.show) +
    picker('schan', 'Where', [['all','Main and Dev'],['main','Main'],['dev','Dev'],['stuck','Never in a world']], SFIND.chan) +
    picker('ssort', 'Sort', SESSION_SORT, SFIND.sort) + '<button class="btn" type="button" id="sreset">Reset</button></div>' +
    '<p class="dim"><span id="scount"></span> · <span id="sweek"></span></p><div id="sessionlist"></div>';
  var set = function (k) { return function () { SFIND[k] = this.value; SFIND.most = {}; fillSessions(); }; };
  el('sfind').oninput = function () {
    // Another search opens the one person it leaves, closed before or not.
    Object.keys(SFIND.open).forEach(function (who) { if (!SFIND.open[who]) delete SFIND.open[who]; });
    set('q').call(this);
  };
  el('sshow').onchange = set('show');
  el('schan').onchange = set('chan');
  el('ssort').onchange = set('sort');
  el('sreset').onclick = function () {
    SFIND.q = ''; SFIND.show = SFIND.chan = 'all'; SFIND.sort = 'last'; SFIND.most = {};
    drawSessions();
    el('sfind').focus();
  };
  fillSessions();
}
function fillSessions() {
  var q = SFIND.q.trim();
  var list = S.sessions.filter(function (s) { return sessionMatches(s, q, SFIND.show, SFIND.chan); });
  var people = sessionPeople(list);
  // Everybody starts closed, but a search that leaves one person opens them,
  // which is how a problem on the board links its session (#3155).
  var open = function (who) { return who in SFIND.open ? SFIND.open[who] : !!q && people.length === 1; };
  if (el('scount')) el('scount').textContent = number(people.length) + (people.length === 1 ? ' person, ' : ' people, ') +
    number(list.length) + ' of ' + number(S.sessions.length) + ' sessions';
  if (el('sreset')) el('sreset').hidden = !SFIND.q && SFIND.show === 'all' && SFIND.chan === 'all' && SFIND.sort === 'last';
  var week = sessionTotals(list);
  if (el('sweek')) el('sweek').textContent = 'last seven days: ' + (!week.n ? 'no sessions' : number(week.n) + (week.n === 1 ? ' session, ' : ' sessions, ') +
    forMins(week.mins) + ', ' + number(week.people) + (week.people === 1 ? ' person' : ' people'));
  if (!paint('sessionlist', people.map(function (p) { return sessionPerson(p, open(p.who)); }).join('') || none('No sessions'))) return;
  var box = el('sessionlist');
  // The page keeps who is open, since the list is drawn anew as sessions come in.
  each(box, '[data-person]', function (b) {
    b.onclick = function (e) { e.preventDefault(); SFIND.open[b.dataset.person] = !open(b.dataset.person); fillSessions(); };
  });
  each(box, '[data-mine]', function (b) { b.oninput = function () { SFIND.mine[b.dataset.mine] = b.value; fillSessions(); }; });
  each(box, '[data-more]', function (b) {
    b.onclick = function () { SFIND.most[b.dataset.more] = (SFIND.most[b.dataset.more] || SESSIONS_SHOWN) + SESSIONS_SHOWN; fillSessions(); };
  });
  each(box, '[data-logs]', function (b) { b.onclick = function () { openLogs(b.dataset.logs, b.dataset.w); }; });
  each(box, '[data-zip]', function (b) { b.onclick = function () { downloadSessionZip(b, announce); }; });
}

/* One session's logs, in a popup: what went wrong, what that machine sent,
   the game server's lines for that time, and what they said in it. While
   they are still playing it is asked for again, so it keeps up. */
var LOGS_EVERY_MS = 15000;
var LOGAT = { sid: '', who: '', tab: 'client', timer: 0 };
function openLogs(sid, who) {
  var row = sessionOf(sid);
  clearTimeout(LOGAT.timer);
  LOGAT = { sid: sid, who: who, tab: 'client', timer: 0 };
  popup([(row && row.name) || who, row && row.chars, row && whenUtc(sessionAt(row))].filter(Boolean).join(' · '),
    '<div id="logtop"></div>' +
    '<div class="tabs" role="tablist" aria-label="Logs">' + [['client', 'Client'], ['server', 'Server'], ['chat', 'Chat']].map(function (t) {
      return '<button type="button" role="tab" id="logtab-' + t[0] + '" data-logtab="' + t[0] + '" aria-controls="logpane">' + t[1] + '</button>';
    }).join('') + '</div>' +
    '<div id="logpane" role="tabpanel" tabindex="0"><p class="dim">Loading</p></div>' +
    '<p class="said bad" id="logsaid" role="alert"></p>' +
    '<div class="row"><button class="btn" type="button" id="logzip" data-zip="' + esc(sid) + '" data-w="' + esc(who) + '">Download zip</button>' +
    '<span class="row" id="logacts"></span><span class="grow"></span><button class="btn main" type="button" data-close>Close</button></div>', 'big');
  each(el('box'), '[data-logtab]', function (b) {
    b.onclick = function () { LOGAT.tab = b.dataset.logtab; logPane(); };
    b.onkeydown = function (e) {
      if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
      var tabs = ['client', 'server', 'chat'];
      LOGAT.tab = tabs[(tabs.indexOf(LOGAT.tab) + (e.key === 'ArrowRight' ? 1 : 2)) % 3];
      logPane();
      el('logtab-' + LOGAT.tab).focus();
    };
  });
  el('logzip').onclick = function () { downloadSessionZip(el('logzip'), logSay); };
  logTabs();
  readLogs();
}
function readLogs() {
  var sid = LOGAT.sid;
  readJson('/api/session-logs?session=' + encodeURIComponent(sid) + '&who=' + encodeURIComponent(LOGAT.who)).then(function (d) {
    if (LOGAT.sid !== sid || !popupOpen() || !el('logpane')) return;
    LOGAT.d = d;
    logSay('');
    logTop();
    logPane();
  }, function (e) {
    if (LOGAT.sid !== sid || !popupOpen() || !el('logpane')) return;
    if (!LOGAT.d) paint('logpane', '');
    logSay('The logs could not be read: ' + e.message + '.', true);
  }).then(function () {
    var row = sessionOf(sid);
    if (LOGAT.sid !== sid || !popupOpen() || !el('logpane') || !row || !sessionPlaying(row)) return;
    LOGAT.timer = setTimeout(readLogs, LOGS_EVERY_MS);
  });
}
function logTabs() {
  each(el('box'), '[data-logtab]', function (b) {
    var on = b.dataset.logtab === LOGAT.tab;
    b.className = on ? 'on' : '';
    b.setAttribute('aria-selected', String(on));
    b.tabIndex = on ? 0 : -1;
  });
  el('logpane').setAttribute('aria-labelledby', 'logtab-' + LOGAT.tab);
}
/* What went wrong, where the logs came from, and the two marks staff put on
   a session: held past the year, and its crash looked at (#2319). */
function logTop() {
  var row = sessionOf(LOGAT.sid), d = LOGAT.d || {}, out = '';
  var why = row && sessionEvidence(row);
  if (why) {
    out += '<div class="issues"><div>' + problemPill(row) + ' <b>' + esc(why) + '</b>' +
      (row.troubleFile ? ' <span class="dim">' + esc(row.troubleFile) + '</span>' : '') + '</div>' +
      (row.troubleLine ? '<code>' + esc(row.troubleLine) + '</code>' : '') + '</div>';
  }
  if (row) out += issuesHtml(row);
  if (d.sent) {
    out += '<p class="dim">Sent by <code>' + esc(d.sent.who || 'unknown') + '</code> · ' + esc(whenUtc(d.sent.at)) + ' · ' + esc(bytesFor(d.sent.bytes)) +
      (d.sent.resent ? ' · <span class="bad">' + esc(d.sent.resent) + ' more sent and refused</span>' : '') + '</p>';
  }
  if (row && row.looked) out += '<p class="dim">Crash looked at by ' + esc(row.lookedBy || 'staff') + ' · ' + esc(whenUtc(row.lookedAt)) + '</p>';
  paint('logtop', out);
  if (!paint('logacts',
      (d.sent ? '<button class="btn' + (d.keep ? ' on' : '') + '" type="button" id="logkeep" aria-pressed="' + !!d.keep + '">' +
        (d.keep ? 'Held past the year' : 'Hold this past the year') + '</button>' : '') +
      (row && row.troubleFile === 'crash.log' ? '<button class="btn' + (row.looked ? ' on' : '') + '" type="button" id="loglooked" aria-pressed="' + !!row.looked + '">' +
        (row.looked ? 'Crash looked at' : 'Mark this crash looked at') + '</button>' : ''))) return;
  if (el('logkeep')) el('logkeep').onclick = function () {
    logMark(this, '/api/session-keep', { session: LOGAT.sid, who: LOGAT.who, keep: !d.keep }, function (j) {
      d.keep = !d.keep;
      if (row) { row.keep = d.keep; row.keptBy = j.keptBy || ''; }
    });
  };
  if (el('loglooked')) el('loglooked').onclick = function () {
    logMark(this, '/api/session-looked', { session: LOGAT.sid, who: LOGAT.who, looked: !row.looked }, function (j) {
      row.looked = !!j.looked; row.lookedBy = j.lookedBy || ''; row.lookedAt = j.lookedAt || 0;
    });
  };
}
/* What a button in the popup did, said in the popup: the page behind it,
   its live region with it, is out of reach while a popup is open. */
function logSay(words, bad) {
  var said = el('logsaid');
  if (!said) return;
  said.className = 'said' + (bad ? ' bad' : '');
  said.textContent = words;
}
function logMark(b, path, body, then) {
  busy(b, true);
  logSay('');
  send(path, body, 'PUT').then(function (j) {
    then(j);
    if (el('logtop')) logTop();
    if (S.at === 'sessions') fillSessions();
  }, function (e) {
    busy(b, false);
    logSay('Not saved: ' + e.message, true);
  });
}
function logPane() {
  logTabs();
  var d = LOGAT.d;
  if (!d) return;
  var row = sessionOf(LOGAT.sid), names = Object.keys(d.client || {});
  var out;
  var get = function (name) {
    return '<button class="btn small" type="button" data-file="' + esc(name) + '" aria-label="' + esc('Download ' + name) + '">Download</button>';
  };
  if (LOGAT.tab === 'client') {
    out = names.length ? names.map(function (n, i) {
      var text = String(d.client[n]);
      // Beside the fold and not in it: its heading is a button already.
      return '<div class="logf"><details' + (i ? '' : ' open') + '><summary>' + esc(n) + ' <span class="dim">' + esc(bytesFor(text.length)) + '</span></summary>' +
        '<pre class="logs" tabindex="0">' + esc(text) + '</pre></details>' + get(n) + '</div>';
    }).join('') : none(row && sessionPlaying(row) ? 'Sent when the game closes' : 'No logs sent');
  } else {
    var text = LOGAT.tab === 'server' ? (d.server || []).join('\n') : chatText(d.chat || []);
    var why = LOGAT.tab === 'server' ? d.serverWhy : d.chatWhy;
    out = text ? '<div class="logf"><p>' + esc(LOGAT.tab === 'server' ? serverLogName(d) : chatFileName(row)) + ' <span class="dim">' + esc(bytesFor(text.length)) + '</span></p>' +
      '<pre class="logs" tabindex="0">' + esc(text) + '</pre>' + get(LOGAT.tab === 'server' ? serverLogName(d) : chatFileName(row)) + '</div>' : none(sentence(why).replace(/\.$/, '') || (LOGAT.tab === 'server' ? 'No lines' : 'Nothing said'));
  }
  if (paint('logpane', out)) each(el('logpane'), '[data-file]', function (b) { b.onclick = function () { downloadLog(b.dataset.file); }; });
}

/* -------------------------------------------------------- hold economy -- */
/*
  WHAT EACH HOLD GATHERS, MAKES AND TRADES (#3164). Patrick, 22 Oct: staff's
  hold economy view is a staff page on the hub. Each game server counts the
  pieces gathered, crafted, bought from and sold to the hold's traders, and
  the hauls between holds, by the day and the hold, and sends them here every
  five minutes; GET /api/economy hands them to staff. Items have no gold
  price on this server, so it is pieces, never value.

  Shaped like the question asked of it, which hold is out of step: one row a
  hold, each count beside its share of every hold's, and a hold's name opens
  what was counted there. The find box takes a hold's name, which narrows the
  rows, or a good's, which narrows the counts, so "where does the iron ore
  come from" is two words typed.

  Fetched when the page opens rather than with /api/all: ninety days of
  counts is the biggest answer the hub reads, and most visits never open it.
*/
var EFIND = { srv: 'main', span: '30', q: '' };
var ECON = null;
var ECON_HOLDS = [
  ['whiterun', 'Whiterun'], ['solitude', 'Haafingar (Solitude)'], ['riften', 'The Rift (Riften)'],
  ['markarth', 'The Reach (Markarth)'], ['windhelm', 'Eastmarch (Windhelm)'], ['falkreath', 'Falkreath'],
  ['morthal', 'Hjaalmarch (Morthal)'], ['dawnstar', 'The Pale (Dawnstar)'], ['winterhold', 'Winterhold'],
  ['ravenrock', 'Solstheim (Raven Rock)'], ['elsewhere', 'No hold']
];
var ECON_KINDS = [
  ['gathered', 'Gathered'], ['crafted', 'Crafted'], ['bought', 'Bought from traders'],
  ['sold', 'Sold to traders'], ['hauled', 'Hauls out'], ['hauledIn', 'Hauls in']
];
function econHoldName(h) {
  for (var i = 0; i < ECON_HOLDS.length; i++) if (ECON_HOLDS[i][0] === h) return ECON_HOLDS[i][1];
  return h;
}

/* The days the span covers, counted back from the server's own today. */
function econDays(srv, span) {
  var today = srv.today || '';
  var days = Object.keys(srv.days || {}).sort();
  if (!today) today = days.length ? days[days.length - 1] : '';
  if (!today) return [];
  var n = Number(span) || 1;
  var t = Date.parse(today + 'T12:00:00Z');
  var want = {};
  for (var i = 0; i < n; i++) want[new Date(t - i * 86400000).toISOString().slice(0, 10)] = true;
  return days.filter(function (d) { return want[d]; });
}

/*
  The counts of one server over some days, added up: per hold, per kind, per
  item key. Hauls are counted where they left; Hauls in is the same hauls read
  from the other end, keyed by the hold they came from.
*/
function econSum(srv, days, q) {
  var out = {};
  ECON_HOLDS.forEach(function (h) { out[h[0]] = {}; });
  var names = srv.names || {};
  var match = function (kind, key) {
    if (!q) return true;
    var shown = kind === 'hauled' ? econHoldName(key) : (names[key] || key);
    return String(shown).toLowerCase().indexOf(q) >= 0;
  };
  days.forEach(function (d) {
    var holds = srv.days[d] || {};
    Object.keys(holds).forEach(function (h) {
      if (!out[h]) return;
      ECON_KINDS.forEach(function (k) {
        var items = (holds[h] || {})[k[0]];
        if (!items) return;
        Object.keys(items).forEach(function (key) {
          if (!match(k[0], key)) return;
          var n = Number(items[key]) || 0;
          var row = out[h][k[0]] = out[h][k[0]] || {};
          row[key] = (row[key] || 0) + n;
          if (k[0] === 'hauled' && out[key]) {
            var back = out[key].hauledIn = out[key].hauledIn || {};
            back[h] = (back[h] || 0) + n;
          }
        });
      });
    });
  });
  return out;
}
function econTotal(items) {
  var n = 0;
  Object.keys(items || {}).forEach(function (k) { n += items[k]; });
  return n;
}


function loadEconomy() {
  var asked = ECON;
  return readJson('/api/economy').then(function (d) {
    ECON = { servers: (d && d.servers) || {}, keepDays: (d && d.keepDays) || 90 };
  }, function (e) {
    // Said in the page, never shown as an empty economy (#2736).
    if (!asked) ECON = { failed: String((e && e.message) || e) };
    else announce('Not updating: ' + ((e && e.message) || e) + '.');
  }).then(function () { if (S.at === 'economy') fillEconomy(); });
}
/* What the find box means: a hold's name picks rows, anything else a good. */
function econView() {
  var srv = ECON && ECON.servers && ECON.servers[EFIND.srv];
  if (!srv) return null;
  var q = EFIND.q.trim().toLowerCase();
  var holds = q ? ECON_HOLDS.filter(function (h) { return h[1].toLowerCase().indexOf(q) >= 0; }) : [];
  var days = econDays(srv, EFIND.span);
  return { srv: srv, days: days, sum: econSum(srv, days, holds.length ? '' : q), holds: holds.length ? holds : ECON_HOLDS, good: q && !holds.length };
}
function econShown(kind, key, names) {
  return kind === 'hauled' || kind === 'hauledIn' ? econHoldName(key) : (names[key] || key);
}
function drawEconomy() {
  el('page').innerHTML = head() + '<div class="row">' +
    picker('esrv', 'Server', SERVERS, EFIND.srv) +
    picker('espan', 'Days', [['1', 'Today'], ['7', '7 days'], ['30', '30 days'], ['90', '90 days']], EFIND.span) +
    finder('efind', 'Find a hold or a good', EFIND.q) +
    '<span class="dim" id="ecount"></span><span class="grow"></span>' +
    '<button class="btn" type="button" id="eexport">Export CSV</button></div><div id="econlist"></div>';
  el('esrv').onchange = function () { EFIND.srv = this.value; fillEconomy(); };
  el('espan').onchange = function () { EFIND.span = this.value; fillEconomy(); };
  el('efind').oninput = function () { EFIND.q = this.value; fillEconomy(); };
  el('eexport').onclick = econExport;
  fillEconomy();
  loadEconomy();
}
function fillEconomy() {
  var v = econView();
  el('eexport').disabled = !v;
  el('ecount').textContent = (v ? v.days.length + (v.days.length === 1 ? ' day' : ' days') + ' with counts' : '') +
    (v && v.srv.at ? ' · Updated ' + ago(v.srv.at) : '');
  if (!ECON) { paint('econlist', none('Loading')); return; }
  if (ECON.failed) { paint('econlist', '<p class="bad">The counts could not be read: ' + esc(ECON.failed) + '.</p>'); return; }
  if (!v || !Object.keys(v.srv.days || {}).length) { paint('econlist', none('Nothing counted on ' + (EFIND.srv === 'dev' ? 'Dev' : 'Main'))); return; }
  var all = {};
  ECON_KINDS.forEach(function (k) {
    all[k[0]] = 0;
    ECON_HOLDS.forEach(function (h) { all[k[0]] += econTotal(v.sum[h[0]][k[0]]); });
  });
  var some = ECON_KINDS.some(function (k) { return all[k[0]] > 0; });
  if (v.good && !some) { paint('econlist', none('Nothing matches')); return; }
  /* Each count has its share of every hold's beside it, which is the number
     that says one hold is doing all of it. */
  if (paint('econlist', table([['Hold']].concat(ECON_KINDS.map(function (k) { return [k[1], 'n']; })), v.holds.map(function (h) {
    var row = v.sum[h[0]];
    var any = ECON_KINDS.some(function (k) { return econTotal(row[k[0]]) > 0; });
    if (h[0] === 'elsewhere' && !any) return '';
    return '<tr>' + cell('Hold', any ? '<button class="lnk" type="button" data-hold="' + h[0] + '">' + esc(h[1]) + '</button>' : esc(h[1])) +
      ECON_KINDS.map(function (k) {
        var n = econTotal(row[k[0]]);
        return cell(k[1], number(n) + (n ? ' <span class="share">' + Math.round(n * 100 / all[k[0]]) + '%</span>' : ''), 'n');
      }).join('') + '</tr>';
  }).join('')))) {
    each(el('econlist'), '[data-hold]', function (b) { b.onclick = function () { econHold(b.dataset.hold); }; });
  }
}
/* What one hold's counts were made of, most first. */
function econHold(h) {
  var v = econView();
  if (!v) return;
  popup(econHoldName(h) + ' · ' + (EFIND.srv === 'dev' ? 'Dev' : 'Main') + ', ' + (EFIND.span === '1' ? 'today' : EFIND.span + ' days'), '<div class="goods">' + ECON_KINDS.map(function (k) {
    var items = v.sum[h][k[0]] || {};
    var keys = Object.keys(items).sort(function (a, b) { return items[b] - items[a] || String(a).localeCompare(String(b)); });
    var what = k[0] === 'hauled' ? 'To' : k[0] === 'hauledIn' ? 'From' : 'Item';
    return keys.length ? '<div><h3>' + esc(k[1]) + ' <span class="tag">' + number(econTotal(items)) + '</span></h3>' +
      table([[what], ['Pieces', 'n']], keys.map(function (key) {
        return '<tr>' + cell(what, esc(econShown(k[0], key, v.srv.names || {}))) + cell('Pieces', number(items[key]), 'n') + '</tr>';
      }).join('')) + '</div>' : '';
  }).join('') + '</div>', 'big');
}
/* The rows on the page, good by good, for a spreadsheet. */
function econExport() {
  var v = econView();
  if (!v) return;
  var rows = [['Server', 'Hold', 'Activity', 'Item or hold', 'Pieces']];
  v.holds.forEach(function (h) {
    ECON_KINDS.forEach(function (k) {
      var items = v.sum[h[0]][k[0]] || {};
      Object.keys(items).forEach(function (item) {
        rows.push([EFIND.srv, h[1], k[1], econShown(k[0], item, v.srv.names || {}), items[item]]);
      });
    });
  });
  var csv = rows.map(function (row) {
    return row.map(function (cell) {
      var value = String(cell);
      // A spreadsheet runs a cell that begins with one of these.
      if (/^[=+@-]/.test(value)) value = "'" + value;
      return '"' + value.replace(/"/g, '""') + '"';
    }).join(',');
  }).join('\r\n');
  var name = 'hold-economy-' + EFIND.srv + '-' + EFIND.span + 'd.csv';
  downloadBlob(name, new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  announce(name + ' downloaded.');
}

/* ---------------------------------------------------------------- live -- */
/*
  LIVE (#9079), every staff role. Patrick, 13 Dec 2026: upstream SkyMP's
  admin panel's live views, in our staff area. Who is in the world on the
  server picked, with their account, where they are and their health; who
  is speaking on its voice service; and for admins, its server log as it
  is written. A person's row opens their pack and profile, and Act warns,
  kicks, silences, lifts a silence, sends a message, gives an item, heals,
  teleports, freezes and unfreezes (Patrick, 16 Dec 2026: "I need to be able
  to give, heal, and telport players to palces and probably more from this
  panel aswell"). The announcement goes to everybody in the world. Each is
  the same act as the in-game word, done by the game server and said in the
  staff channel; which of them somebody may use is the site's to say.

  Asked every LIVE_EVERY_MS while this page is open and the tab is shown,
  and not at all otherwise. The parts that change are drawn into their own
  boxes.
*/
var LIVE_EVERY_MS = 2000;
var LIVE_LOG_KEPT = 1000;
var LIVE = { srv: 'main', data: null, failed: '', log: [], logNext: -1, logWhy: '', timer: 0, act: 'warn', lookId: '' };
var LIVE_ACTS = [['warn', 'Warn'], ['kick', 'Kick'], ['silence', 'Silence'], ['unsilence', 'Lift a silence'],
                 ['message', 'Message'], ['give', 'Give'], ['heal', 'Heal'], ['teleport', 'Teleport'],
                 ['freeze', 'Freeze'], ['unfreeze', 'Unfreeze']];
// Which fields each act uses; the rest are hidden while it is picked.
var LIVE_FIELDS = { warn: ['why'], kick: ['why'], silence: ['min', 'why'], unsilence: [], message: ['why'],
                    give: ['item', 'count'], heal: [], teleport: ['place', 'to'], freeze: ['why'], unfreeze: [] };
var LIVE_GIVE_MOST = 100000;
var LIVE_STATE = { waiting: 'Waiting for the game server', done: 'Done', failed: 'Not done', late: 'Not answered' };

function liveWhen(ms) {
  var s = Math.max(0, Math.round((Date.now() - ms) / 1000));
  return s < 60 ? s + ' s ago' : Math.round(s / 60) + ' min ago';
}

function liveSchedule() {
  if (LIVE.timer) { clearTimeout(LIVE.timer); LIVE.timer = 0; }
  if (S.at !== 'live') return;
  LIVE.timer = setTimeout(liveTick, LIVE_EVERY_MS);
}
function liveTick() {
  LIVE.timer = 0;
  if (S.at !== 'live') return;
  if (document.hidden) return liveSchedule();
  var srv = LIVE.srv;
  api('/api/staff/live?server=' + srv + '&log=' + LIVE.logNext).then(function (r) {
    return r.json().catch(function () { return {}; }).then(function (j) {
      if (!r.ok) throw new Error(whyWords(r.status, j));
      return j;
    });
  }).then(function (d) {
    if (srv !== LIVE.srv) return;
    LIVE.data = d; LIVE.failed = '';
    if (d.log) {
      if (d.log.ok) {
        LIVE.log = LIVE.log.concat(d.log.lines || []).slice(-LIVE_LOG_KEPT);
        LIVE.logNext = d.log.next; LIVE.logWhy = '';
      } else { LIVE.logWhy = d.log.why || 'the log could not be read'; LIVE.logNext = -1; }
    }
    liveParts();
  }).catch(function (e) {
    if (srv !== LIVE.srv) return;
    LIVE.failed = String((e && e.message) || e); LIVE.data = null; LIVE.log = []; LIVE.logNext = -1; LIVE.lookId = '';
    liveParts();
  }).then(liveSchedule, liveSchedule);
}
document.addEventListener('visibilitychange', function () {
  if (!document.hidden && S.at === 'live' && !LIVE.timer) liveTick();
});

function drawLive() {
  el('page').innerHTML = head() + '<div class="row">' + picker('livesrv', 'Server', SERVERS, LIVE.srv) +
    '<span class="dim" id="livefresh" role="status"></span><span class="grow"></span>' +
    '<button class="btn main" type="button" id="liveann" hidden>Announce</button></div>' +
    '<h2>In the world <span class="tag" id="liven"></span></h2><div id="livepeople"></div>' +
    '<h2>Speaking now</h2><div id="livespeak"></div>' +
    '<h2>Asked from the site</h2><div id="liveasks"></div>' +
    (S.me.admin ? '<h2>Server log</h2><pre class="logs tall" id="livelog" tabindex="0" aria-label="Server log"></pre>' : '');
  el('livesrv').onchange = function () {
    LIVE.srv = this.value; LIVE.data = null; LIVE.failed = ''; LIVE.log = []; LIVE.logNext = -1; LIVE.logWhy = ''; LIVE.lookId = '';
    liveParts();
    liveTick();
  };
  el('liveann').onclick = liveAnnounce;
  liveParts();
  if (!LIVE.timer) liveTick();
}
function liveAsk(body) {
  body.server = LIVE.srv;
  return send('/api/staff/live', body);
}
function liveCan(act) {
  return !!(LIVE.data && Array.isArray(LIVE.data.actions) && LIVE.data.actions.indexOf(act) >= 0);
}
function liveActs() { return LIVE_ACTS.filter(function (o) { return liveCan(o[0]); }); }
function liveAnnounce() {
  ask({
    title: 'Announce on ' + (LIVE.srv === 'dev' ? 'Dev' : 'Main'), go: 'Announce',
    body: '<textarea class="in" id="boxtext" maxlength="300" aria-label="Announcement" placeholder="Announcement"></textarea>',
    send: function () {
      var text = el('boxtext').value.trim();
      if (!text) return 'Write the announcement.';
      return liveAsk({ act: 'announce', text: text }).then(function () { liveTick(); return 'Announcement asked for.'; });
    }
  });
}
/* Everything staff can do to one person, one popup. */
function livePerson(pid, name) {
  var acts = liveActs();
  if (!acts.some(function (o) { return o[0] === LIVE.act; })) LIVE.act = (acts[0] || [''])[0];
  var others = ((LIVE.data && LIVE.data.people) || []).filter(function (p) { return p.pid !== pid; });
  var line = function (f, words, html) { return '<label class="lbl" for="' + f + '" data-f="' + f + '">' + words + '</label>' + html; };
  ask({
    title: name + ' · profile ' + pid, go: 'Send',
    body: '<div class="form">' + field('liveact', 'What', picker('liveact', 'What to do', acts, LIVE.act)) +
      line('livemin', 'Minutes', '<input class="in" id="livemin" inputmode="numeric" value="30">') +
      line('liveitem', 'Item', '<input class="in" id="liveitem" maxlength="100" placeholder="Name or form id">') +
      line('livecount', 'How many', '<input class="in" id="livecount" inputmode="numeric" value="1">') +
      line('liveplace', 'Place', '<input class="in" id="liveplace" maxlength="120" placeholder="Whiterun">') +
      line('liveto', 'Or to', '<select class="in" id="liveto"><option value="">Nobody</option>' + others.map(function (p) {
        return '<option value="' + esc(p.pid) + '" data-name="' + esc(p.name || '') + '">' + esc((p.name || 'somebody') + ' · ' + p.pid) + '</option>';
      }).join('') + '</select>') +
      line('livewhy', '<span id="livewhyis">Why</span>', '<input class="in" id="livewhy">') + '</div>',
    send: function () {
      var body = liveBody(pid, name);
      return typeof body === 'string' ? body : liveAsk(body).then(function () {
        liveTick();
        return liveWord(body.act) + ' asked for: ' + name + '.';
      });
    }
  });
  el('liveact').onchange = liveFields;
  liveFields();
}
function liveWord(act) {
  return (LIVE_ACTS.filter(function (o) { return o[0] === act; })[0] || [act, act === 'announce' ? 'Announce' : act])[1];
}
/* Shows the fields the act picked uses, and hides the rest. */
function liveFields() {
  LIVE.act = el('liveact').value;
  var uses = LIVE_FIELDS[LIVE.act] || ['why'];
  ['min', 'item', 'count', 'place', 'to', 'why'].forEach(function (f) {
    var off = uses.indexOf(f) < 0;
    el('live' + f).hidden = off;
    each(el('box'), '[data-f="live' + f + '"]', function (l) { l.hidden = off; });
  });
  el('livewhyis').textContent = LIVE.act === 'message' ? 'Message' : 'Why';
}
/* The ask those fields make, or what is missing from it. */
function liveBody(pid, name) {
  var act = el('liveact').value, why = el('livewhy').value.trim();
  var body = { act: act, pid: pid, name: name };
  if (act === 'message') {
    if (!why) return 'Write the message.';
    body.text = why;
  } else body.why = why;
  if (act === 'silence') body.minutes = Number(el('livemin').value);
  if (act === 'give') {
    body.item = el('liveitem').value.trim();
    body.count = Number(el('livecount').value);
    if (!body.item) return 'Say what to give.';
    if (!(body.count >= 1 && body.count <= LIVE_GIVE_MOST && Math.floor(body.count) === body.count)) {
      return 'How many is a whole number, 1 to ' + LIVE_GIVE_MOST + '.';
    }
  }
  if (act === 'teleport') {
    var to = Number(el('liveto').value) || 0, place = el('liveplace').value.trim();
    if (to && place) return 'Pick a place or a person, not both.';
    if (!to && !place) return 'Pick a place or a person.';
    if (to) {
      var opt = el('liveto').options[el('liveto').selectedIndex];
      body.toPid = to;
      body.toName = opt ? opt.getAttribute('data-name') || '' : '';
    } else body.place = place;
  }
  return body;
}
/* What an ask was, in words, for the table of asks. */
function liveWhat(a) {
  var named = liveWord(a.act);
  if (a.act === 'silence') return named + ' ' + a.minutes + ' min';
  if (a.act === 'give') return named + ' ' + a.count + ' ' + (a.item || '');
  if (a.act === 'teleport') return named + ' to ' + (a.place || a.toName || ('profile ' + a.toPid));
  return named;
}
function profileOf(p) {
  return esc(p.name || 'somebody') + ' <span class="faint">profile ' + esc(p.pid) + '</span>';
}
function liveParts() {
  if (S.at !== 'live' || !el('livepeople')) return;
  var d = LIVE.data;
  if (!d || !d.log) { LIVE.log = []; LIVE.logNext = -1; }
  var fresh = el('livefresh');
  fresh.className = LIVE.failed || (d && d.at && !d.fresh) ? 'bad' : 'dim';
  fresh.textContent = LIVE.failed ? 'No answer: ' + LIVE.failed : !d ? 'Loading' : !d.at ? 'Nothing heard from this server yet'
    : (d.fresh ? 'Updated ' : 'Not updating, last heard ') + liveWhen(d.at);
  el('liveann').hidden = !liveCan('announce');
  el('liven').textContent = d ? d.people.length : '';
  var acts = liveActs().length;
  if (paint('livepeople', !d ? '' : !d.people.length ? none('Nobody in the world')
    : table([['Character'], ['Account'], ['Where'], ['Health', 'n'], ['On for', 'n'], ['']], d.people.map(function (p) {
      var who = esc(p.pid) + '" data-name="' + esc(p.name || 'somebody') + '" aria-label="';
      return '<tr>' + cell('Character', profileOf(p) +
          (p.silenced ? ' <span class="pill report">silenced ' + esc(p.silenced) + ' min</span>' : '') +
          (p.frozen ? ' <span class="pill idea">frozen</span>' : '')) +
        cell('Account', esc(p.accountName || '') + (p.account ? '<div class="faint">' + esc(p.account) + '</div>' : '')) +
        cell('Where', esc(p.place || p.cell || '')) +
        cell('Health', p.health === null || p.health === undefined ? '' : esc(p.health) + '%', 'n') +
        cell('On for', p.sessionMinutes == null ? '' : esc(forMins(p.sessionMinutes)), 'n') +
        cell('', '<div class="acts">' + (acts ? '<button class="btn small" data-liveact="' + who + esc('Act: ' + (p.name || 'somebody')) + '">Act</button>' : '') +
          (liveCan('look') ? '<button class="btn small" data-livelook="' + who + esc('Pack: ' + (p.name || 'somebody')) + '">Pack</button>' : '') + '</div>') + '</tr>';
    }).join('')))) {
    each(el('livepeople'), '[data-liveact]', function (b) { b.onclick = function () { livePerson(Number(b.dataset.liveact), b.dataset.name); }; });
    each(el('livepeople'), '[data-livelook]', function (b) { b.onclick = function () { livePack(Number(b.dataset.livelook), b.dataset.name); }; });
  }
  paint('livespeak', !d ? '' : !d.speakersOk ? '<p class="bad">' + esc(sentence(d.speakersWhy || 'the voice service did not answer')) + '</p>'
    : !d.speakers.length ? none('Nobody') : '<div class="row">' + d.speakers.map(function (p) {
      return '<span class="tag">' + profileOf(p) + (p.mode ? ' · ' + esc(p.mode) : '') + '</span>';
    }).join('') + '</div>');
  var asks = d ? d.asks.filter(function (a) { return a.act !== 'look'; }) : [];
  paint('liveasks', !asks.length ? none('Nothing in the last half hour')
    : table([['Asked'], ['What'], ['Who'], ['By'], ['Why'], ['Done']], asks.map(function (a) {
      return '<tr>' + cell('Asked', esc(liveWhen(a.at))) + cell('What', esc(liveWhat(a))) +
        cell('Who', a.pid ? profileOf(a) : 'everybody') + cell('By', esc(a.byName)) +
        cell('Why', esc(a.text || a.why || '')) +
        cell('Done', esc((LIVE_STATE[a.state] || a.state) + (a.said ? ': ' + a.said : '')), a.state === 'done' ? 'ok' : a.state === 'waiting' ? '' : 'bad') + '</tr>';
    }).join('')));
  livePackFill();
  var log = el('livelog');
  if (log) {
    var atEnd = log.scrollTop + log.clientHeight >= log.scrollHeight - 8;
    log.textContent = LIVE.logWhy ? 'The log could not be read: ' + LIVE.logWhy + '.' : LIVE.log.join('\n');
    if (atEnd) log.scrollTop = log.scrollHeight;
  }
}
/* One person's pack and profile. The game server is asked, and the popup
   fills with its answer. */
function livePack(pid, name) {
  LIVE.lookId = '';
  popup(name + ' · profile ' + pid, '<div id="livelook"></div>', 'big');
  paint('livelook', none('Asking the game server'));
  liveAsk({ act: 'look', pid: pid }).then(function (j) {
    LIVE.lookId = j.row.id;
    liveTick();
  }, function (e) { paint('livelook', '<p class="bad">' + esc(e.message) + '</p>'); });
}
function livePackFill() {
  if (!LIVE.lookId || !LIVE.data || !el('livelook')) return;
  var mine = LIVE.data.asks.filter(function (a) { return a.id === LIVE.lookId; })[0];
  if (!mine || mine.state === 'waiting') return;
  paint('livelook', mine.look ? liveLook(mine.look) : '<p class="bad">' + esc(sentence(mine.said || 'the game server sent no pack')) + '</p>');
}
function liveLook(l) {
  var n = function (v, after) { return v === null || v === undefined ? 'not known' : v + (after || ''); };
  return '<dl class="facts">' + [
    ['Where', (l.place || l.cell || 'not known') + (l.pos && l.pos.length ? ' (' + l.pos.join(', ') + ')' : '')],
    ['Health', n(l.health, '%')], ['Magicka', n(l.magicka, '%')], ['Stamina', n(l.stamina, '%')],
    ['Food', n(l.food)], ['Drink', n(l.drink)], ['Rest', n(l.rest)], ['Warmth', n(l.temp)],
    ['Class', l.cls || 'not chosen'], ['Profession', l.prof || 'not chosen'], ['Gold', number(l.gold)]
  ].map(function (f) { return '<div><dt class="lbl">' + f[0] + '</dt><dd>' + esc(f[1]) + '</dd></div>'; }).join('') + '</dl>' +
    (!l.pack.length ? none('Empty pack') : table([['Item'], ['How many', 'n'], ['Record']], l.pack.map(function (e) {
      return '<tr>' + cell('Item', esc(e.name) + (e.worn ? ' <span class="pill">worn</span>' : '')) +
        cell('How many', number(e.count), 'n') + cell('Record', '<code>' + esc(e.record) + '</code>') + '</tr>';
    }).join('')) + (l.more ? none('More in the pack than fits here') : ''));
}

/* ----------------------------------------------------- gold and trades -- */
/*
  GOLD AND TRADES (#6270). Every trade and every move of gold between
  people, which each game server sends here as it happens; GET /api/ledger
  hands staff what matches. Searched the way a staff member asks: a Discord
  account (copied from Linked accounts), a profile number, or a character's
  name. Flagged only narrows it to the moves of 1000 gold or more that the
  staff channel was told about.

  Asked of the site on every search rather than loaded whole: 90 days of
  every trade on both servers is far more than one page should hold. Asked
  again every LEDGER_EVERY_MS while the page is open.
*/
var LEDGER_EVERY_MS = 15000;
var LFIND = { srv: 'main', q: '', flagged: false };
var LEDG = null;
/*
  TAKE BACK (#6271), admins only, under the log: gold or a thing taken back
  out of a character, online or not, by the game server that holds it. A
  row's Take back fills the form with whoever received it and what they
  got. The asks and what each game server did with them are listed under
  the form; a game server takes its asks every 30 seconds.
*/
var TB = { pid: '', record: 'gold', count: '', why: '' };
var TBROWS = null;

function ledgerWho(p) {
  if (!p) return '<span class="faint">nobody</span>';
  return esc(p.name || 'somebody') +
    (p.pid ? ' <span class="faint">profile ' + esc(String(p.pid)) + '</span>' : '') +
    (p.account ? ' <span class="faint">account ' + esc(p.account) + '</span>' : '');
}
function ledgerWhat(gold, things) {
  var bits = [];
  if (gold) bits.push(number(gold) + ' gold');
  (things || []).forEach(function (t) { bits.push(t.c + ' ' + (t.n || t.desc || 'something')); });
  return bits.length ? esc(bits.join(', ')) : '<span class="faint">nothing</span>';
}
var LEDGER_KIND = { trade: 'Trade', sale: 'Sale to the company',
                    take: 'Took gold', drop: 'Dropped gold', put: 'Put gold away',
                    takeback: 'Taken back by staff', staff: 'Guild trader, by staff', theft: 'Stolen' };

function ledgerPath(q, flagged) {
  return '/api/ledger?server=' + encodeURIComponent(LFIND.srv) + '&q=' + encodeURIComponent(q) + (flagged ? '&flagged=1' : '');
}
function ledgerKey(r) { return JSON.stringify([r.at, r.kind, r.from, r.to, r.gold, r.things]); }
var ledgerTimer = 0;
var ledgerAsked = '';
/* The newest question wins: an answer to an older one is dropped. */
function loadLedger() {
  var path = ledgerAsked = ledgerPath(LFIND.q.trim(), LFIND.flagged);
  var had = LEDG && LEDG.path === path && LEDG.rows ? LEDG : null;
  clearTimeout(ledgerTimer);
  ledgerTimer = setTimeout(ledgerAgain, LEDGER_EVERY_MS);
  return readJson(path).then(function (d) {
    if (path !== ledgerAsked) return;
    var rows = (d && d.rows) || [], seen = {};
    if (had) had.rows.forEach(function (r) { seen[ledgerKey(r)] = true; });
    LEDG = { path: path, rows: rows, more: !!(d && d.more), keepDays: (d && d.keepDays) || 90, fresh: {} };
    // What came in since the last answer shows for a moment.
    if (had) rows.forEach(function (r) { if (!seen[ledgerKey(r)]) LEDG.fresh[ledgerKey(r)] = true; });
    fillLedger();
  }, function (e) {
    // Said in the page, never shown as an empty log (#2736).
    if (path !== ledgerAsked) return;
    LEDG = { path: path, failed: String((e && e.message) || e) };
    fillLedger();
  });
}
function ledgerAgain() {
  if (S.at !== 'ledger') return;
  if (document.hidden) { ledgerTimer = setTimeout(ledgerAgain, LEDGER_EVERY_MS); return; }
  loadLedger();
  if (S.me.admin) loadTakeBack();
}
function drawLedger() {
  el('page').innerHTML = head() + '<div class="row">' + picker('lsrv', 'Server', SERVERS, LFIND.srv) +
    '<input type="search" class="in find wide" id="lfind" aria-label="An account, a profile number or a character" placeholder="An account, a profile number or a character" value="' + esc(LFIND.q) + '">' +
    '<label class="check"><input type="checkbox" id="lflag"' + (LFIND.flagged ? ' checked' : '') + '> Flagged only</label>' +
    orderControl('ledger') + '<span class="dim" id="lcount"></span></div><div id="ledgerlist"></div>' + takeBackPanel();
  var wait = 0;
  el('lsrv').onchange = function () { LFIND.srv = this.value; loadLedger(); };
  el('lflag').onchange = function () { LFIND.flagged = this.checked; loadLedger(); };
  el('lfind').oninput = function () {
    LFIND.q = this.value;
    clearTimeout(wait);
    wait = setTimeout(loadLedger, 250);
  };
  wireOrder('ledger', fillLedger);
  wireTakeBack();
  fillLedger();
  loadLedger();
  if (S.me.admin) { fillTakeBack(); loadTakeBack(); }
}
var LEDGER_HEADS = [['When'], ['What'], ['From'], ['Gave'], ['To'], ['Gave back'], ['Where'], ['']];
function fillLedger() {
  if (S.at !== 'ledger' || !el('ledgerlist')) return;
  var rows = (LEDG && LEDG.rows) || [];
  el('lcount').textContent = LEDG && LEDG.rows ? number(rows.length) + (LEDG.more ? '+' : '') + ' · Kept ' + LEDG.keepDays + ' days' : '';
  if (!paint('ledgerlist', !LEDG ? none('Loading') : LEDG.failed ? '<p class="bad">The log could not be read: ' + esc(LEDG.failed) + '.</p>'
    : !rows.length ? none('Nothing') : table(LEDGER_HEADS, dateOrder(rows, 'ledger', function (r) { return r.at; }).map(function (r) {
      var back = r.kind === 'trade' || r.kind === 'sale';
      var got = r.to && r.to.pid && (r.gold || (r.things || []).length);
      return '<tr class="' + (r.flagged ? 'flag' : '') + (LEDG.fresh[ledgerKey(r)] ? ' fresh' : '') + '">' +
        cell('When', esc(when(r.at))) +
        cell('What', esc(LEDGER_KIND[r.kind] || r.kind) + (r.flagged ? ' <span class="pill bug">flagged</span>' : '')) +
        cell('From', r.from ? ledgerWho(r.from) : esc(r.source || 'nobody')) + cell('Gave', ledgerWhat(r.gold, r.things)) +
        cell('To', r.to ? ledgerWho(r.to) : esc(r.source || 'nobody')) + cell('Gave back', back ? ledgerWhat(r.backGold, r.backThings) : '') +
        cell('Where', esc(r.where || '')) +
        cell('', S.me.admin && got ? '<button class="btn small" data-tb="' + esc(r.to.pid) + '" data-tbrec="' +
          esc(r.gold ? 'gold' : (r.things[0].desc || '')) + '" data-tbn="' + esc(r.gold || r.things[0].c) + '" data-at="' + esc(r.at) +
          '" aria-label="' + esc('Take back from ' + (r.to.name || 'profile ' + r.to.pid)) + '">Take back</button>' : '') + '</tr>';
    }).join('')))) return;
  each(el('ledgerlist'), '[data-tb]', function (b) {
    b.onclick = function () {
      TB.pid = b.dataset.tb; TB.record = b.dataset.tbrec; TB.count = b.dataset.tbn;
      takeBackFields();
      el('tbwhy').focus();
    };
  });
}

function loadTakeBack() {
  return readJson('/api/staff/takeback').then(function (d) {
    TBROWS = { rows: (d && d.rows) || [] };
  }, function (e) {
    TBROWS = { failed: String((e && e.message) || e) };
  }).then(fillTakeBack);
}
function takeBackPanel() {
  if (!S.me.admin) return '';
  return '<h2>Take back</h2><div class="tbf">' +
    '<input class="in" id="tbpid" inputmode="numeric" aria-label="Profile number" placeholder="Profile number">' +
    '<input class="in" id="tbrec" aria-label="Gold, or a record" placeholder="gold, or a record">' +
    '<input class="in" id="tbn" inputmode="numeric" aria-label="How many" placeholder="How many">' +
    '<input class="in" id="tbwhy" aria-label="Why" placeholder="Why">' +
    '<button class="btn main" type="button" id="tbgo">Take back</button></div>' +
    '<p class="said bad" id="tbsaid" role="alert"></p><div id="tblist"></div>';
}
function takeBackFields() {
  el('tbpid').value = TB.pid; el('tbrec').value = TB.record; el('tbn').value = TB.count; el('tbwhy').value = TB.why;
  el('tbsaid').textContent = '';
}
function fillTakeBack() {
  if (S.at !== 'ledger' || !el('tblist')) return;
  paint('tblist', !TBROWS ? none('Loading') : TBROWS.failed ? '<p class="bad">The asks could not be read: ' + esc(TBROWS.failed) + '.</p>'
    : !TBROWS.rows.length ? none('Nothing taken back') : table([['Asked'], ['Server'], ['From'], ['What'], ['By'], ['Why'], ['Done']], TBROWS.rows.map(function (r) {
      var done = r.state === 'waiting' ? 'Waiting' : r.state === 'done' ? 'Took ' + number(r.took) + ' of ' + number(r.count) + (r.answer ? ' (' + r.answer + ')' : '')
        : 'Not done: ' + (r.answer || 'no reason given');
      return '<tr>' + cell('Asked', esc(when(r.at))) + cell('Server', r.server === 'dev' ? 'Dev' : 'Main') +
        cell('From', esc(r.whoName || 'somebody') + ' <span class="faint">profile ' + esc(r.pid) + '</span>') +
        cell('What', esc(number(r.count) + ' ' + r.name)) + cell('By', esc(r.byName)) + cell('Why', esc(r.why)) +
        cell('Done', esc(done), r.state === 'waiting' ? '' : r.state === 'done' ? 'ok' : 'bad') + '</tr>';
    }).join('')));
}
function wireTakeBack() {
  if (!el('tbgo')) return;
  takeBackFields();
  [['tbpid', 'pid'], ['tbrec', 'record'], ['tbn', 'count'], ['tbwhy', 'why']].forEach(function (f) {
    el(f[0]).oninput = function () { TB[f[1]] = this.value; };
  });
  el('tbgo').onclick = takeBack;
}
/* Whether the ledger knows the profile is asked first, so a mistyped number
   is caught before anybody says yes to it (Patrick's yes, round six). The site
   refuses one it does not know as well. */
function takeBack() {
  var bad = function (words) { if (el('tbsaid')) el('tbsaid').textContent = words; };
  var ask1 = { server: LFIND.srv, profileId: Number(TB.pid), record: String(TB.record).trim(), count: Number(TB.count), why: String(TB.why).trim() };
  bad('');
  if (!/^\d+$/.test(String(TB.pid).trim()) || !ask1.record || !/^\d+$/.test(String(TB.count).trim()) || !ask1.why) {
    return bad('Profile number, what, how many and why are all needed.');
  }
  var srv = ask1.server === 'dev' ? 'Dev' : 'Main';
  busy(el('tbgo'), true);
  readJson(ledgerPath(String(ask1.profileId), false)).then(function (d) {
    busy(el('tbgo'), false);
    if (!((d && d.rows) || []).length) return bad('Profile ' + ask1.profileId + ' is not in the ledger on ' + srv + '. Nothing was asked.');
    ask({
      title: 'Take back ' + number(ask1.count) + ' ' + ask1.record + ' from profile ' + ask1.profileId + '?',
      sub: srv + ' · ' + ask1.why, go: 'Take back', bad: true,
      send: function () { return send('/api/staff/takeback', ask1).then(function () { return 'Asked. Waiting for the game server.'; }); },
      done: function () {
        TB = { pid: '', record: 'gold', count: '', why: '' };
        if (el('tbpid')) takeBackFields();
        loadTakeBack();
      }
    });
  }, function (e) { busy(el('tbgo'), false); bad('Nothing was asked: ' + e.message + '.'); });
}

/* ------------------------------------------------------------- gallery -- */
/*
  The staff gallery. Waiting pictures have Accept and Delete, live ones
  Delete. Public send and browse stays on /gallery.

  Pending comes from /api/gallery/pending; accepted from /api/public (the same
  set /gallery shows). Accept posts /api/gallery/approve; Delete uses DELETE
  /api/gallery/approved, which also clears a pending name.

  Smaller copies (#3218). A waiting card shows each copy that came with the
  picture beside it, and Accept names the copies it showed, so only those
  go out with it. A still picture with no copies (one sent before them, or
  from a launcher that sends none) has Make smaller copies: they are made
  here, from the picture on the card, by copies.js. On a live picture they
  go out at once.
*/
var GAL_STILL = /\.(png|jpe?g|webp)$/i;
var GAL_FILM = /\.(mp4|webm|mov|m4v)$/i;
/* What was typed over each waiting picture's description (#4575), by name,
   kept here so the list being asked for again never takes it away. */
var GALALT = {};
/* What the last question of /api/gallery/pending and /api/public said. */
var GAL = null;
/* The pictures in the grid, in the order they are drawn, by name. */
function galNames(box) {
  var out = [];
  Array.prototype.forEach.call(box.querySelectorAll('[data-galok],[data-galdel]'), function (b) {
    var n = b.getAttribute('data-galok') || b.getAttribute('data-galdel');
    if (n && out.indexOf(n) < 0) out.push(n);
  });
  return out;
}
/* What runs once the grid is drawn again after an action on one picture
   (#4421): focus goes to that picture's first button, or to the picture now
   in its place, or to the page's heading when the grid is empty, and the
   words are said. Without it the redraw threw the pressed button away and
   focus fell to the top of the page. */
function galAfter(name, words) {
  var box = el('galgrid');
  var at = box ? galNames(box).indexOf(name) : -1;
  return function (grid) {
    var names = galNames(grid);
    var pick = names.indexOf(name) >= 0 ? name : names[Math.min(Math.max(at, 0), names.length - 1)];
    var hit = null;
    Array.prototype.forEach.call(grid.querySelectorAll('button'), function (b) {
      if (hit || !pick) return;
      if (b.getAttribute('data-galcopy') === pick || b.getAttribute('data-galok') === pick ||
          b.getAttribute('data-galdel') === pick) hit = b;
    });
    if (!hit) hit = el('page') && el('page').querySelector('h1');
    if (hit) hit.focus();
    announce(words());
  };
}
function drawUploads() {
  el('page').innerHTML = head() + '<div class="row"><h2 class="grow">Waiting <span class="tag" id="galn"></span></h2>' +
    orderControl('gallery') + '</div><div id="galgrid"></div>';
  wireOrder('gallery', fillGallery);
  fillGallery();
  loadGalleryStaff();
}
function loadGalleryStaff(after) {
  // Either read failing is said in the grid. It used to read a refused answer
  // as an empty list and to leave the old list up when the site did not
  // answer at all (#2736).
  return Promise.all([readJson('/api/gallery/pending'), readJson('/api/public')]).then(function (pair) {
    GAL = { pending: (pair[0] && pair[0].pending) || [], live: (pair[1] && pair[1].gallery) || [] };
    COUNTS.uploads = GAL.pending.length;
  }, function (e) {
    GAL = { failed: String((e && e.message) || 'no answer from the site') };
  }).then(function () {
    if (S.at !== 'uploads' || !el('galgrid')) return;
    fillGallery();
    if (after) after(el('galgrid'));
  });
}
function galPicture(href, name, words, cls) {
  return '<a class="' + cls + '" href="' + esc(href) + '" target="_blank" rel="noopener">' + (GAL_FILM.test(name)
    ? '<video src="' + esc(href) + '" muted playsinline preload="metadata" aria-label="' + esc(words) + '"></video>'
    : '<img src="' + esc(href) + '" alt="' + esc(words) + '" loading="lazy">') + '</a>';
}
function galWaiting(g) {
  var href = '/up/' + encodeURIComponent(g.name);
  var copies = (g.copies || []).filter(function (n) { return n === 800 || n === 1600; });
  var alt = Object.prototype.hasOwnProperty.call(GALALT, g.name) ? GALALT[g.name] : (g.alt || '');
  var by = g.by || g.from || '';
  return '<div class="q">' + galPicture(href, g.name, g.alt || g.by || 'Waiting picture', 'pic') +
    '<div class="mid"><div>' + (by ? 'By <b>' + esc(by) + '</b>' : 'No name') + ' <span class="dim">· ' + esc(when(g.at)) +
      (g.note ? ' · ' + esc(g.note) : '') + '</span></div>' +
    '<input class="in" maxlength="200" data-galalt="' + esc(g.name) + '" value="' + esc(alt) + '" placeholder="Description" aria-label="' + esc('Description, ' + g.name) + '">' +
    (alt.trim() ? '' : '<span class="bad">No description</span>') +
    (copies.length ? '<div class="row">' + copies.map(function (n) {
      return '<a href="' + href + '?w=' + n + '" target="_blank" rel="noopener">' + n + ' px copy</a>';
    }).join('') + '</div>' : '') + '</div>' +
    '<div class="do"><button class="btn small main" data-galok="' + esc(g.name) + '" data-galshown="' + copies.join(',') + '" aria-label="' + esc('Accept: ' + g.name) + '">Accept</button>' +
    (!copies.length && GAL_STILL.test(g.name) ? '<button class="btn small" data-galcopy="' + esc(g.name) + '" data-galfrom="' + href + '">Make smaller copies</button>' : '') +
    '<button class="btn small bad" data-galdel="' + esc(g.name) + '" data-galpend="1" aria-label="' + esc('Delete: ' + g.name) + '">Delete</button></div></div>';
}
function galLive(g) {
  var href = g.url || ('/shot/' + encodeURIComponent(g.name));
  return '<div class="shot">' + galPicture(href, g.name, g.alt || g.by || 'Live picture', 'pic') +
    '<div class="cap"><span class="grow">' + esc(g.by || 'No name') + '</span>' +
    (!g.srcset && GAL_STILL.test(g.name) ? '<button class="btn small" data-galcopy="' + esc(g.name) + '" data-galfrom="' + esc(href) + '">Make smaller copies</button>' : '') +
    '<button class="btn small bad" data-galdel="' + esc(g.name) + '" aria-label="' + esc('Delete: ' + g.name) + '">Delete</button></div></div>';
}
function fillGallery() {
  if (S.at !== 'uploads' || !el('galgrid')) return;
  el('galn').textContent = GAL && GAL.pending ? GAL.pending.length : '';
  if (!GAL) { paint('galgrid', none('Loading')); return; }
  if (GAL.failed) { paint('galgrid', '<p class="bad">The gallery could not be read: ' + esc(GAL.failed) + '.</p>'); return; }
  // A live picture sent before the site kept its time is ordered by its place.
  var live = dateOrder(GAL.live, 'gallery', function (g) { return g.at || GAL.live.indexOf(g) + 1; });
  if (!paint('galgrid', '<div class="queue">' + (dateOrder(GAL.pending, 'gallery', function (g) { return g.at; }).map(galWaiting).join('') || none('Nothing waiting')) + '</div>' +
      '<h2>Live <span class="tag">' + live.length + '</span></h2>' +
      (live.length ? '<div class="shots">' + live.map(galLive).join('') + '</div>' : none('Nothing live')))) return;
  var box = el('galgrid');
  each(box, '[data-galalt]', function (i) { i.oninput = function () { GALALT[i.getAttribute('data-galalt')] = i.value; }; });
  each(box, '[data-galok]', function (b) { b.onclick = function () { galAccept(b); }; });
  each(box, '[data-galcopy]', function (b) { b.onclick = function () { galCopies(b); }; });
  each(box, '[data-galdel]', function (b) { b.onclick = function () { galDelete(b.dataset.galdel, b.getAttribute('data-galpend') === '1'); }; });
}
function galAccept(b) {
  var name = b.dataset.galok, alt = null;
  each(el('galgrid'), '[data-galalt]', function (x) { if (x.getAttribute('data-galalt') === name) alt = x; });
  if (!alt || !alt.value.trim()) { announce('Write a description before Accept.'); if (alt) alt.focus(); return; }
  var words = '', after = galAfter(name, function () { return words; });
  busy(b, true);
  send('/api/gallery/approve', { name: name, alt: alt.value,
    copies: b.dataset.galshown ? b.dataset.galshown.split(',').map(Number) : [] }).then(function () {
    delete GALALT[name];
    words = 'Accepted. It is on the gallery.';
  }, function (e) { words = 'Not accepted: ' + e.message; }).then(function () { loadGalleryStaff(after); });
}
function galCopies(b) {
  var name = b.dataset.galcopy, words = '', after = galAfter(name, function () { return words; });
  busy(b, true);
  api(b.dataset.galfrom).then(function (r) {
    if (!r.ok) throw new Error('the site answered ' + r.status + ' for the picture');
    return r.blob();
  }).then(function (blob) { return window.galleryCopies.send(blob, name); }).then(function (done) {
    words = done.bad ? sentence(done.bad) : done.made.length ? 'Smaller copies made.' : 'It is small enough already.';
  }).catch(function (e) { words = 'No copies made: ' + ((e && e.message) || 'no answer') + '.'; })
    .then(function () { loadGalleryStaff(after); });
}
/* One question (#2352, option C): removing deletes the file. The site keeps
   a picture somebody reported, out of sight, for 30 days so staff can look
   into the report, then deletes it. */
function galDelete(name, waiting) {
  var after;
  ask({
    title: waiting ? 'Delete this picture?' : 'Delete this live picture?',
    sub: name + ' · its file is deleted; a reported one is kept out of sight for 30 days', go: 'Delete', bad: true,
    send: function () {
      after = galAfter(name, function () { return 'Deleted.'; });
      return send('/api/gallery/approved', { name: name }, 'DELETE').then(function () { return 'Deleted.'; });
    },
    done: function () { delete GALALT[name]; loadGalleryStaff(after); }
  });
}

/* ------------------------------------------------------------- roadmap -- */
/*
  The list /roadmap shows (#10150; site/lib/roadmap.js), in its two parts.
  Every button saves the whole list, over the one this page last read, and it
  is on the site at once. ROAD is { was, list: { now, later } }, or { failed }.
  ROADSAVES counts the saves, so a read asked for before one and answered
  after it, which holds the list from before, is not drawn over it.
*/
var ROAD = null, ROADSAVES = 0;
var ROAD_PARTS = [['now', 'Working on now'], ['later', 'Later']];
function loadRoadmap() {
  var asked = ROADSAVES;
  return readJson('/api/roadmap').then(function (d) { if (asked === ROADSAVES) ROAD = d; }, function (e) {
    if (!ROAD || ROAD.failed) ROAD = { failed: String((e && e.message) || 'no answer from the site') };
    else throw e;
  }).then(fillRoadmap, function (e) { announce('Not updating: ' + e.message + '.'); });
}
function drawRoadmap() {
  el('page').innerHTML = head('<a class="btn" href="/roadmap" target="_blank" rel="noopener">Open the page</a>' +
    '<button class="btn main" type="button" id="rmadd">Add</button>') + '<div id="rmlist"></div>';
  el('rmadd').onclick = function () { roadAsk('later', -1); };
  fillRoadmap();
  loadRoadmap();
}
function roadPart(key) { return ROAD_PARTS.filter(function (p) { return p[0] === key; })[0][1]; }
function fillRoadmap() {
  if (S.at !== 'roadmap' || !el('rmlist')) return;
  el('rmadd').disabled = !(ROAD && ROAD.list);
  if (!ROAD) { paint('rmlist', none('Loading')); return; }
  if (ROAD.failed) { paint('rmlist', '<p class="bad">The roadmap could not be read: ' + esc(ROAD.failed) + '.</p>'); return; }
  var n = 0;
  if (!paint('rmlist', ROAD_PARTS.map(function (p) {
    var rows = ROAD.list[p[0]], to = p[0] === 'now' ? 'later' : 'now';
    return '<h2>' + p[1] + ' <span class="tag">' + rows.length + '</span></h2>' + (rows.length ? table([['Order'], ['Name'], ['Details'], ['']], rows.map(function (r, i) {
      var b = function (act, words, said, off) {
        return '<button class="btn small' + (act === 'remove' ? ' bad' : '') + '" type="button" data-road="' + act + '" data-name="' + esc(r.name) + '"' +
          (off ? ' aria-disabled="true"' : '') + ' aria-label="' + esc(said + ': ' + r.name) + '">' + words + '</button>';
      };
      return '<tr>' + cell('Order', String(++n)) + cell('Name', '<b>' + esc(r.name) + '</b>' + (r.kind ? '<div class="dim">' + esc(r.kind) + '</div>' : '')) + cell('Details', esc(r.text)) +
        cell('', '<div class="acts">' + b('up', 'Up', 'Move up', !i) + b('down', 'Down', 'Move down', i === rows.length - 1) +
          b('part', 'To ' + roadPart(to), 'Move to ' + roadPart(to)) + b('edit', 'Edit', 'Edit') + b('remove', 'Remove', 'Remove') + '</div>') + '</tr>';
    }).join('')) : none('Nothing here'));
  }).join(''))) return;
  each(el('rmlist'), '[data-road]', function (b) { b.onclick = function () { roadPress(b.dataset.road, b.dataset.name); }; });
}
/* Where the item with this name is: { key, at }, or null. */
function roadAt(name) {
  var hit = null;
  ROAD_PARTS.forEach(function (p) {
    ROAD.list[p[0]].forEach(function (r, i) { if (r.name === name) hit = { key: p[0], at: i }; });
  });
  return hit;
}
/* Saves the list as change leaves it; change answers in words when it cannot
   be made any more. A save refused because somebody else
   saved first brings theirs with it, which is what is drawn then. */
function roadSave(change) {
  var list = JSON.parse(JSON.stringify(ROAD.list));
  var cannot = change(list);
  if (cannot) return Promise.reject(new Error(cannot));
  return send('/api/roadmap', { was: ROAD.was, list: list }, 'PUT').then(function (j) {
    ROADSAVES++;
    ROAD = { was: j.was, list: j.list };
    fillRoadmap();
  }, function (e) {
    if (e.answer && e.answer.list) { ROADSAVES++; ROAD = { was: e.answer.was, list: e.answer.list }; fillRoadmap(); }
    throw e;
  });
}
function roadPress(act, name) {
  var w = roadAt(name);
  if (!w) return;
  if (act === 'edit') { roadAsk(w.key, w.at); return; }
  if (act === 'remove') {
    ask({ title: 'Remove from the roadmap', sub: name, go: 'Remove', bad: true, send: function () {
      return roadSave(function (list) {
        var is = roadAt(name);
        if (!is) return name + ' is not on the list any more.';
        list[is.key].splice(is.at, 1);
      }).then(function () { return name + ' removed.'; });
    } });
    return;
  }
  var to = act === 'part' ? (w.key === 'now' ? 'later' : 'now') : w.key;
  roadSave(function (list) {
    var row = list[w.key].splice(w.at, 1)[0];
    // To the end of Working on now, and to the front of Later: the numbers
    // run on through both, so its place in the order stays the nearest one.
    var at = act === 'part' ? (to === 'now' ? list.now.length : 0) : w.at + (act === 'up' ? -1 : 1);
    list[to].splice(at, 0, row);
  }).then(function () { announce(name + ' moved' + (act === 'part' ? ' to ' + roadPart(to) : act === 'up' ? ' up' : ' down') + '.'); },
    function (e) { announce(e.message); });
}
/* Adds an item (at -1), or changes the one at this place. */
function roadAsk(key, at) {
  var had = at < 0 ? { name: '', kind: 'Rework / Overhaul / Bug Fixes', text: '' } : ROAD.list[key][at];
  ask({ title: at < 0 ? 'Add to the roadmap' : 'Edit', go: at < 0 ? 'Add' : 'Save', body: '<div class="form">' +
      field('rmname', 'Name', '<input class="in" id="rmname" maxlength="80" value="' + esc(had.name) + '">') +
      field('rmkind', 'Kind of work', '<input class="in" id="rmkind" maxlength="60" value="' + esc(had.kind) + '">') +
      field('rmtext', 'Details', '<textarea class="in" id="rmtext" rows="3" maxlength="300">' + esc(had.text) + '</textarea>') +
      (at < 0 ? field('rmpart', 'Part', picker('rmpart', 'Part', ROAD_PARTS, key)) : '') + '</div>',
    send: function () {
      var row = { name: el('rmname').value.trim(), kind: el('rmkind').value.trim(), text: el('rmtext').value.trim() };
      if (!row.name) return 'Give it a name.';
      var into = at < 0 ? el('rmpart').value : '';
      return roadSave(function (list) {
        // By its name: the list may have been read again under the popup.
        var is = at < 0 ? null : roadAt(had.name);
        if (at < 0) list[into].push(row);
        else if (is) list[is.key][is.at] = row;
        else return had.name + ' is not on the list any more.';
      }).then(function () { return row.name + (at < 0 ? ' added.' : ' saved.'); });
    } });
}

/* --------------------------------------------------------------- inbox -- */
var INBOXAT = { tab: 'new' };
var REPLY_MAX = 1500;
/* A report as its buttons and the Delete question name it. */
function inboxName(n) {
  return (n.about ? 'about ' + n.about + ', ' : '') + (n.title || 'a report with no title');
}
/* A row waits until somebody marks it done, here or in the game, or the
   ticket or issue it follows closes. One somebody in the game has taken
   still waits. */
function inboxOpen(n) { return n.state !== 'closed'; }
/* Why a row is on the Done tab: who marked it, or what it follows closing. */
function inboxDone(n) {
  var how = n.closedHow || (n.closedBy ? 'by ' + n.closedBy : '');
  return 'Done' + (how ? ', ' + how : '') + (n.closedAt ? ', ' + ago(n.closedAt) : '');
}
function inboxRow(id) { return S.inbox.filter(function (x) { return x.id === id; })[0]; }
/* What a report is: one about a person and a call for help from the game
   (#414) say so, rather than reading as a bug. */
function inboxKind(n) {
  return (n.kind === 'idea' || n.kind === 'report' || n.kind === 'help' ||
          n.kind === 'ticket' || n.kind === 'problem') ? n.kind : 'bug';
}
/* One button on one row (#4418). The page used to send back the whole list it
   loaded, which deleted every report sent since and brought back rows a
   deletion request had taken out. The site applies this one change to the
   inbox as it is now and answers with that inbox, which is drawn. */
function inboxAct(id, act) {
  /* Focus goes back to this row once the inbox is drawn again, or to the row
     that took its place, and the result is said (#4421). The row is only
     changed from the site's answer, so a save that did not land draws it as
     it was. */
  var was = inboxRow(id), at = inboxShown().indexOf(was);
  var name = was ? inboxName(was) : 'that report';
  return send('/api/inbox', { id: id, act: act }, 'PUT').then(function (j) {
    if (Array.isArray(j.inbox)) S.inbox = j.inbox;
    return { done: 'Marked done', reopen: 'Put back as new', delete: 'Deleted' }[act] + ': ' + name + '.';
  }, function (e) {
    // The site's reason, signed out or admins only among them (#4187).
    if (e.answer && Array.isArray(e.answer.inbox)) S.inbox = e.answer.inbox;
    throw new Error('Not saved: ' + name + '. ' + e.message);
  }).then(function (words) { return { words: words, focus: function () { fillInbox(); inboxFocus(id, at); } }; });
}
/* The two that ask nothing first. */
function inboxPress(id, act) {
  var at = inboxShown().indexOf(inboxRow(id));
  inboxAct(id, act).then(function (r) { r.focus(); announce(r.words); },
    function (e) { fillInbox(); inboxFocus(id, at); announce(e.message); });
}
/* A button on the row with this id, or failing that on the row now at the
   same place in the list, or the page's heading when the list is empty. */
function inboxFocus(id, at) {
  var page = el('page');
  if (!page) return;
  var bs = Array.prototype.slice.call(page.querySelectorAll('button'));
  var on = function (want) {
    return bs.filter(function (b) {
      return b.getAttribute('data-done') === want || b.getAttribute('data-reopen') === want ||
             b.getAttribute('data-forget') === want;
    })[0];
  };
  var shown = inboxShown();
  var next = shown[Math.min(Math.max(at, 0), shown.length - 1)];
  var hit = on(id) || (next && on(next.id)) || page.querySelector('h1');
  if (hit) hit.focus();
}
/* The open tab's rows, in the order they are drawn. */
function inboxShown() {
  return dateOrder(S.inbox, 'inbox', function (n) { return n.at; })
    .filter(function (n) { return inboxOpen(n) === (INBOXAT.tab === 'new'); });
}
function drawInbox() {
  el('page').innerHTML = head() + '<div class="row"><div class="tabs grow" role="tablist" aria-label="Inbox">' +
    ['new', 'done'].map(function (t) {
      return '<button type="button" role="tab" id="inboxtab-' + t + '" data-inboxtab="' + t + '" aria-controls="inboxlist"></button>';
    }).join('') + '</div>' + orderControl('inbox') + '</div><div id="inboxlist" role="tabpanel"></div>';
  each(el('page'), '[data-inboxtab]', function (b) {
    b.onclick = function () { INBOXAT.tab = b.dataset.inboxtab; fillInbox(); };
    b.onkeydown = function (e) {
      if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
      INBOXAT.tab = INBOXAT.tab === 'new' ? 'done' : 'new';
      fillInbox();
      el('inboxtab-' + INBOXAT.tab).focus();
    };
  });
  wireOrder('inbox', fillInbox);
  fillInbox();
}
function inboxHtml(n) {
  var name = esc(inboxName(n)), open = inboxOpen(n), kind = inboxKind(n);
  var button = function (key, words, bad) {
    return '<button class="btn small' + (bad ? ' bad' : '') + '" data-' + key + '="' + esc(n.id) + '" aria-label="' + esc(words) + ': ' + name + '">' + esc(words) + '</button>';
  };
  return '<div class="note" data-i="' + esc(n.id) + '"><div class="line"><span class="pill ' + kind + '">' + kind + '</span>' +
    '<b>' + (n.about ? 'About ' + esc(n.about) + ': ' : '') + esc(n.title) + '</b>' +
    '<span class="dim">' + (n.by ? esc(n.by) + ' · ' : '') + '<span title="' + esc(when(n.at)) + '">' + esc(ago(n.at)) + '</span>' +
      // A problem's issue on the public board names this row by its id
      // rather than who sent it or where (#5505), so the row shows it.
      (n.kind === 'problem' ? ' · report ' + esc(n.id) : '') +
      (n.ticket === 'launcher-support' ? ' · support ticket ' + esc(n.id) : '') +
      (n.issue ? ' · <a href="https://github.com/ThornswoodRP/Thornswood/issues/' + esc(n.issue) + '">issue ' + esc(n.issue) + '</a>' : '') +
      (!open ? ' · ' + esc(inboxDone(n)) : n.state === 'taken' ? ' · taken by ' + esc(n.claimedBy || 'staff') : '') + '</span>' +
    '<span class="acts">' + (!open ? '' : /^\d{15,25}$/.test(String(n.discordId || ''))
      ? button('reply', (n.replies || []).length ? 'Reply again' : 'Reply') : '<span class="pill">no Discord</span>') +
      (open ? button('done', 'Done') + button('forget', 'Not doing', true)
        : button('reopen', 'Put it back') + button('forget', 'Delete', true)) + '</span></div>' +
    (n.detail ? '<div class="det">' + esc(n.detail) + '</div>' : '') +
    (n.kind === 'report' && n.targetPlace ? '<div class="dim">Reported character: ' + esc(n.targetPlace.cell) + ' · ' + esc((n.targetPlace.pos || []).join(', ')) + '</div>' : '') +
    (n.kind === 'report' && Array.isArray(n.nearbyChat) && n.nearbyChat.length ? '<details><summary>Nearby chat <span class="tag">' + n.nearbyChat.length + '</span></summary><pre class="logs" tabindex="0">' +
      n.nearbyChat.map(function (row) { return esc(sessionTime(row.at) + '  ' + row.name + ' #' + row.profile + '  [' + row.kind + ']  ' + row.text); }).join('\n') + '</pre></details>' : '') +
    (n.replies || []).map(function (r) {
      return '<div class="reply">' + esc(r.text) + '<div class="dim">' + esc(r.by || 'Staff') + ' · ' + esc(when(r.at)) + ' · <span' +
        (r.state === 'sent' ? '' : ' class="bad"') + '>' + esc(r.state) + '</span></div></div>';
    }).join('') + '</div>';
}
function fillInbox() {
  if (S.at !== 'inbox' || !el('inboxlist')) return;
  var fresh = S.inbox.filter(inboxOpen).length;
  each(el('page'), '[data-inboxtab]', function (b) {
    var t = b.dataset.inboxtab, on = t === INBOXAT.tab;
    b.textContent = t === 'new' ? 'New ' + fresh : 'Done ' + (S.inbox.length - fresh);
    b.className = on ? 'on' : '';
    b.setAttribute('aria-selected', String(on));
    b.tabIndex = on ? 0 : -1;
  });
  el('inboxlist').setAttribute('aria-labelledby', 'inboxtab-' + INBOXAT.tab);
  if (!paint('inboxlist', inboxShown().map(inboxHtml).join('') || none(INBOXAT.tab === 'new' ? 'Nothing waiting' : 'None'))) return;
  /* Each button names the report it acts on (#4421): a list of buttons that
     all say Delete tells a screen reader nothing about which. */
  var box = el('inboxlist');
  each(box, '[data-reply]', function (b) { b.onclick = function () { inboxReply(b.dataset.reply); }; });
  each(box, '[data-done]', function (b) { b.onclick = function () { inboxPress(b.dataset.done, 'done'); }; });
  each(box, '[data-reopen]', function (b) { b.onclick = function () { inboxPress(b.dataset.reopen, 'reopen'); }; });
  each(box, '[data-forget]', function (b) {
    b.onclick = function () {
      var n = inboxRow(b.dataset.forget), focus;
      ask({
        // Not doing it is deleting it (Patrick, 23 Dec 2026).
        title: (n && inboxOpen(n) ? 'Not doing "' : 'Delete "') + (n ? inboxName(n) : 'this report') + '"?',
        sub: 'It is deleted from the inbox, and that cannot be undone.' + (n && n.issue ? ' Its issue on the board stays.' : ''),
        go: n && inboxOpen(n) ? 'Not doing' : 'Delete', bad: true,
        send: function () { return inboxAct(b.dataset.forget, 'delete').then(function (r) { focus = r.focus; return r.words; }); },
        done: function () { focus(); }
      });
    };
  });
}
/* A private reply by our bot (Patrick's yes, round six). An answer that never came is not a
   reply that was not sent, so it says to look before sending again. */
function inboxReply(id) {
  var n = inboxRow(id);
  if (!n) return;
  ask({
    title: 'Reply to ' + (n.by || 'the sender'), sub: inboxName(n), go: 'Send by Discord',
    body: '<textarea class="in" id="boxtext" maxlength="' + REPLY_MAX + '" aria-label="Your reply" placeholder="Your reply"></textarea>',
    send: function () {
      var text = el('boxtext').value;
      if (!text.trim()) return 'Write the reply first.';
      return api('/api/inbox/reply', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: id, reply: text }) })
        .then(function (r) {
          return r.json().then(function (j) {
            if (Array.isArray(j.inbox)) { S.inbox = j.inbox; fillInbox(); }
            if (!r.ok) throw { told: true, message: sentence(j.error || 'the reply could not be sent') };
            return 'Sent to ' + (n.by || 'them') + ' by Discord.';
          });
        }).catch(function (e) {
          throw e && e.told ? e : new Error('Delivery was not confirmed. Check Discord before sending again.');
        });
    }
  });
}

/* ---------------------------------------------------------------- open -- */
// A problem filed on the board links its session as /sessions?find=<id>
// (#3155): the page search starts with it.
(function () {
  var f = new URLSearchParams(location.search).get('find');
  if (f) SFIND.q = String(f).slice(0, 80);
})();

/* A Discord sign in that did not finish comes back to the page it began on
   with ?discord= and one of three words (#4406, the callback in
   site\lib\serve.js). It is said where the person is: on the gate's error
   line, read at once, and on the page if the hub opens signed in. Only these
   three words are shown, and as text. home.js says the same three lines, and
   site\tests\test-4406-signin-failure-line.js holds the two equal. */
var SIGNIN_WORDS = {
  cancelled: 'You cancelled the Discord sign in, so you are still signed out. Sign in again whenever you are ready.',
  expired: 'That Discord sign in ran out of time before it finished. Sign in again to carry on.',
  failed: 'Discord could not sign you in just then. Give it a minute and try again.'
};
var SIGNIN_SAID = (function () {
  var word = new URLSearchParams(location.search).get('discord');
  if (word === null) return '';
  history.replaceState({}, '', location.pathname);
  return Object.prototype.hasOwnProperty.call(SIGNIN_WORDS, word) ? SIGNIN_WORDS[word] : '';
})();
if (SIGNIN_SAID) el('err').textContent = SIGNIN_SAID;

/* 401 is signed out, and the gate. Any other refusal, or an answer that is
   not JSON, is the site not answering as it should, which is not being
   signed out (#4187). */
api('/api/hello').then(function (r) {
  if (!r.ok && r.status !== 401) return unreachable(whyWords(r.status));
  return r.json().then(function (d) {
    S.discord = !!(d && d.discord);
    if (d && d.name) account(d.name);
    if (!S.discord) {
      el('gatediscord').hidden = true;
      el('pwbox').hidden = false;
    }
    if (d && (d.admin || d.dev || d.sharedLive)) start();
    else if (d && d.name) noRole(d.name);
    else if (r.ok) start();
    else showGate();
  }, function () { unreachable('its answer could not be read'); });
}, function () { unreachable(whyWords(0)); });

// The sign in button on the gate had a bare /auth/discord with no back, so
// everybody who signed in from here landed on the public front page and had to
// find their way to the panel a second time. Send them back to the page they
// were already trying to open.
function showGate() {
  var a = el('gatediscord');
  if (a) {
    var back = location.pathname;
    if (!/^\/[A-Za-z0-9\/_-]*$/.test(back) || back === '/') back = '/hub';
    a.href = '/auth/discord?back=' + encodeURIComponent(back);
  }
  el('gate').style.display = 'flex';
}
/* Signed in, and no role that opens the hub. */
function noRole(name) {
  showGate();
  el('err').textContent = (name || 'This account') + ' has no staff role.';
}

/* The site did not answer the hub's first questions as it should: a
   restart, a proxy error, an answer that was not JSON (#4187). That used to
   show the sign in gate as if the person were signed out. The gate's box
   says what happened instead and offers no sign in, since signing in again
   would not help; a reload asks again. */
function unreachable(why) {
  showGate();
  el('gatediscord').hidden = true;
  el('pwbox').hidden = true;
  el('err').textContent = 'The hub could not open: ' + why + '. Reload in a minute.';
}
