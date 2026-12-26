
/*
  The hero video starts once the page has loaded, not as this script runs
  (#2777). It is 3.3 MB, and asked for at once it shared a phone's connection
  with the still under it, the picture the page opens on, which then took 3.4
  to 6.8 seconds to show. The still has the line to itself until it is in,
  and the video paints over it when it plays.

  It never starts for somebody who has asked their system for less motion:
  there is no autoplay attribute, so nothing plays that this does not start,
  and the still is what stays. Nor once somebody has pressed the button
  before the page loaded, which is their answer.

  Nothing here throws: matchMedia is asked only where it exists (narrow()
  below asks it unguarded), so no try is needed (#2736).
*/
var m = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)');

var bannerVideo = document.querySelector('video.art'), bannerMotion = document.getElementById('bannerMotion');
if (bannerVideo && bannerMotion) {
  var bannerAsked = false;
  bannerMotion.hidden = false;
  function motionLabel() {
    bannerMotion.setAttribute('aria-label', bannerVideo.paused ? 'Play background animation' : 'Pause background animation');
    bannerMotion.innerHTML = '<span aria-hidden="true">' + (bannerVideo.paused ? '&#9654;' : '&#10074;&#10074;') + '</span>';
  }
  bannerVideo.addEventListener('play', motionLabel);
  bannerVideo.addEventListener('pause', motionLabel);
  bannerMotion.addEventListener('click', function () {
    bannerAsked = true;
    if (bannerVideo.paused) bannerVideo.play().catch(motionLabel);
    else bannerVideo.pause();
  });
  if (!(m && m.matches)) {
    window.addEventListener('load', function () {
      if (!bannerAsked) bannerVideo.play().catch(motionLabel);
    });
  }
  motionLabel();
}

var burger = document.getElementById('burger'), nav = document.getElementById('nav');
// The same width home.css folds the menu at (#3293).
function narrow(){ return window.matchMedia('(max-width:85em)').matches; }
function shut(){ if (narrow()) { nav.hidden = true; burger.setAttribute('aria-expanded','false'); burger.setAttribute('aria-label','Open menu'); } else { nav.hidden = false; } }
shut();
window.addEventListener('resize', shut);
burger.onclick = function(){
  nav.hidden = !nav.hidden;
  burger.setAttribute('aria-expanded', String(!nav.hidden));
  burger.setAttribute('aria-label', nav.hidden ? 'Open menu' : 'Close menu');
};
document.addEventListener('keydown', function (e) {
  if (e.key === 'Escape' && burger.getAttribute('aria-expanded') === 'true') {
    shut(); if (burger.focus) burger.focus();
  }
});
Array.prototype.forEach.call(nav.querySelectorAll('a'), function(a){ a.onclick = shut; });

/*
  A small router. Every section is a real address because a link to the roadmap
  should open the roadmap, not the front page with instructions to scroll.
  The written pages are markdown on the server, so fixing a sentence is an edit
  to a file rather than a deploy.
*/
var PAGES = { '/world':1, '/rules':1, '/join':1, '/credits':1,
              '/classes':1, '/known':1, '/help':1,
              '/privacy':1, '/terms':1, '/cookies':1 };
var here = location.pathname.replace(/\/+$/, '').toLowerCase() || '/';
// The pages the site gates itself, sending the age gate or the page by the
// cookie ageOk() reads (#4330, #5624). The same list as AGE_PAGES in
// site/lib/pages.js, which site/tests/test-age-gate.js holds the same.
var AGE_PAGES = { '/downloads': 1, '/join': 1 };

/* The public header is cached. Ask for identity on this browser only. */
(function publicSignIn() {
  var box = document.getElementById('navAccount');
  var link = document.getElementById('navSignIn');
  if (!box || !link) return;
  link.href = '/auth/discord?back=' + encodeURIComponent(here);
  fetch('/api/hello', { credentials: 'same-origin' }).then(function (r) { return r.json(); }).then(function (me) {
    if (!me.name) return;
    // The name is a word here, not a link: there is no account page.
    var face = document.createElement('span'), name = document.createElement('span');
    face.className = 'nav-face';
    face.setAttribute('aria-hidden', 'true');
    face.textContent = String(me.name).trim().charAt(0).toUpperCase();
    name.className = 'nav-name';
    name.textContent = me.name;
    box.removeChild(link);
    box.appendChild(face);
    box.appendChild(name);
    var hub = document.getElementById('navHub');
    if (hub) hub.hidden = !(me.admin || me.dev || me.sharedLive);
    var out = document.createElement('button');
    out.className = 'nav-sign-out';
    out.type = 'button';
    out.textContent = 'Sign out';
    out.onclick = function () {
      out.disabled = true;
      fetch('/api/logout', { method: 'POST', credentials: 'same-origin' }).then(function () { location.reload(); }, function () { out.disabled = false; });
    };
    box.appendChild(out);
  }).catch(function (e) { console.warn('Could not read public sign-in status', e); });
})();

/* The open page's link in the top bar says so (#4127): aria-current="page"
   on the one link to where this is, and on no other. Only the breadcrumb
   said it before. Every public page is this file and this script, a whole
   load each, so this runs once a page. */
function markCurrent(bar, at) {
  var links = bar.querySelectorAll('a');
  for (var k = 0; k < links.length; k++) {
    if (links[k].getAttribute('href') === at) links[k].setAttribute('aria-current', 'page');
    else links[k].removeAttribute('aria-current');
  }
}
markCurrent(nav, here);


/* The part of a page its address names. A written page's sections are folds
   (site/lib/written.js), so the one named, or the one holding what is named,
   is opened before it is scrolled to: the footer's /world#accord. */
function jumpToHash() {
  var id = (location.hash || '').replace(/^#/, '');
  if (!id) return;
  var go = function () {
    var el = document.getElementById(id) ||
             document.querySelector('[name="' + id.replace(/"/g, '') + '"]');
    for (var up = el; up; up = up.parentNode) if (up.tagName === 'DETAILS') up.open = true;
    if (el && el.scrollIntoView) el.scrollIntoView();
  };
  // Twice: once now, and once after the browser has laid the page out, because
  // a long document reflows as the fonts land and the first position is wrong.
  go();
  if (window.requestAnimationFrame) requestAnimationFrame(function () { setTimeout(go, 60); });
  else setTimeout(go, 60);
}
window.addEventListener('hashchange', jumpToHash);

// A deadline covers the response body too. Never retry a submission silently.
function request(url, options) {
  options = options || {};
  var ctl = window.AbortController && !options.signal ? new AbortController() : null;
  var opts = Object.assign({}, options);
  if (ctl) opts.signal = ctl.signal;
  var duration = options.body && typeof options.body.size === 'number' ? 120000 : 15000;
  return new Promise(function (resolve, reject) {
    var timer = setTimeout(function () {
      if (ctl) ctl.abort();
      reject(new Error('The site did not answer in time.'));
    }, duration);
    fetch(url, opts).then(function (r) {
      return r.json().catch(function (e) { if (!r.ok) return {}; throw e; }).then(function (data) {
        if (!r.ok && (!opts.method || opts.method === 'GET')) throw new Error('The site could not load this information.');
        return {ok:r.ok, status:r.status, json:function () { return Promise.resolve(data); }};
      });
    }).then(function (r) { clearTimeout(timer); resolve(r); }, function (e) { clearTimeout(timer); reject(e); });
  });
}
/* The site's public data, asked for once a page load (#4393). The part of
   this script every page runs reads it for the status line, the news and the
   front page's pictures, and the gallery reads it for its pictures; each
   asked on its own, so the gallery asked twice on every load, and each ask
   counted against the visitor's request limit. Both now take this one
   answer. Back from another page (pageshow) is a new look at who is in the
   world, so that one asks afresh. */
var publicAsked = null;
function publicData() {
  if (!publicAsked) publicAsked = request('/api/public?galleryLimit=24', { credentials: 'same-origin' });
  return publicAsked;
}
// Reduce large still pictures before uploading. Animated GIFs stay intact.
function preparePicture(file) {
  if (file.size > 25 * 1024 * 1024) return Promise.reject(new Error('Pictures must be 25 MB or smaller.'));
  if (file.size <= 2 * 1024 * 1024 || /\.gif$/i.test(file.name) ||
      !window.createImageBitmap || !window.File) return Promise.resolve(file);
  return createImageBitmap(file).then(function (image) {
    var scale = Math.min(1, 2560 / Math.max(image.width, image.height));
    var canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(image.width * scale));
    canvas.height = Math.max(1, Math.round(image.height * scale));
    var context = canvas.getContext('2d');
    if (!context) { image.close(); return file; }
    context.drawImage(image, 0, 0, canvas.width, canvas.height); image.close();
    return new Promise(function (resolve) {
      canvas.toBlob(function (blob) {
        resolve(blob && blob.type === 'image/webp' && blob.size < file.size
          ? new File([blob], file.name.replace(/\.[^.]+$/, '') + '.webp', {type:'image/webp'}) : file);
      }, 'image/webp', 0.85);
    });
  }).catch(function () { return file; });
}
/* A picture's smaller copies (#3218), made and sent by copies.js after the
   picture. '' when they went or none was needed, or a sentence saying
   which did not go. */
function sendCopies(file, name) {
  if (!/\.(png|jpe?g|webp)$/i.test(file.name || '')) return Promise.resolve('');
  return window.galleryCopies.send(file, name).then(function (r) {
    return r.bad ? r.bad + ', so it will show at full size until staff make them.' : '';
  });
}
function show(html) {
  document.getElementById('landing').hidden = true;
  var page = document.getElementById('page');
  page.hidden = false;
  document.getElementById('pagebody').innerHTML = html;
  // The server wrote this page's own title from its one list of them (BLURB
  // in site/lib/pages.js, #3138). A page that list does not name keeps the bare name,
  // and takes its heading instead.
  var h1 = document.querySelector('#pagebody h1');
  if (document.title === 'Thornswood' && h1 && h1.textContent) document.title = h1.textContent + ' \u00b7 Thornswood';
  bindPage();
}
/* The Find boxes and the server picker of a written page, which do nothing
   without this script and so are shown by it. Find keeps the rows or the
   folds with those words in them, wherever they are in the fold. */
function bindPage() {
  var body = document.getElementById('pagebody');
  if (!body || !body.querySelectorAll) return;
  Array.prototype.forEach.call(body.querySelectorAll('[data-scripted]'), function (el) { el.hidden = false; });
  Array.prototype.forEach.call(body.querySelectorAll('input[data-find]'), function (box) {
    box.hidden = false;
    box.oninput = function () {
      var want = box.value.trim().toLowerCase();
      var list = document.getElementById(box.getAttribute('data-find'));
      Array.prototype.forEach.call(list ? list.children : [], function (row) {
        row.hidden = !!want && row.textContent.toLowerCase().indexOf(want) < 0;
      });
    };
  });
  var server = document.getElementById('kserver');
  if (server) server.onchange = function () {
    var shown = 0;
    var rows = body.querySelectorAll('.issue');
    Array.prototype.forEach.call(rows, function (row) {
      row.hidden = !!server.value && (' ' + row.getAttribute('data-where') + ' ').indexOf(' ' + server.value + ' ') < 0;
      if (!row.hidden) shown++;
    });
    var none = document.getElementById('knone');
    if (none) none.hidden = !!shown || !rows.length;
  };
}
/* An open page follows what it was drawn from: asked again each minute while
   it is looked at, and drawn again only when the answer changed. A failed ask
   leaves the page as it is and the next minute asks again. first is the
   answer the page was drawn from, or null to take the next one as that. */
function keepUp(url, first, draw) {
  var last = first === null ? null : JSON.stringify(first);
  setInterval(function () {
    if (document.hidden) return;
    request(url).then(function (r) { return r.json(); }).then(function (d) {
      var now = JSON.stringify(d);
      if (last !== null && now !== last) draw(d);
      last = now;
    }).catch(function (e) { console.warn('Could not refresh ' + url, e); });
  }, 60000);
}

/* A page the server sent with its content keeps it (#4446). The server
   writes /news, /roadmap and /gallery into #pagebody (publicPageBody in
   site/lib/public.js), and this script still asks the API on those pages to
   draw them again. That ask used to end, on a dropped connection, a timeout
   or the request limit, in show() putting "Could not load it." over the
   page that had loaded fine. Whether the server sent a body is read here,
   before anything is drawn over it: if it did, a failed ask leaves it as it
   is. Only a page that came with nothing says it could not load, and gives a
   Try again button, which asks the server for the whole page again. */
var pageBody = document.getElementById('pagebody');
// The age gate the site sends in place of a gated page (#5624, AGE_PAGES
// below) is not that page's content, so a page drawn over it may still say
// it could not load.
var pageSent = !!(pageBody && pageBody.children && pageBody.children.length) &&
  !(AGE_PAGES[here] && document.getElementById('ageGate'));
function pageFailed(title) {
  if (pageSent) return;
  show('<h1>' + esc(title) + '</h1><p>Could not load it. The site did not answer in time, or answered with an error.</p>' +
       '<p><button class="btn" type="button" id="pageAgain">Try again</button></p>');
  document.getElementById('pageAgain').addEventListener('click', function () { location.reload(); });
}

/* Hard eighteen-and-over door on /downloads and /join only. Remembered in
   localStorage, with a cookie fallback. Confirming is a statement kept as a
   record, not verification of age. The rest of the site stays open.

   BOTH COPIES EXPIRE, AND BOTH CARRY THE POLICY (#2192). Until 11 October the
   localStorage copy was a bare "1" that never expired, so clearing cookies
   left the gate open for ever, against the one year privacy.md promises.
   Now localStorage holds {"v": AGE_POLICY, "until": <ms>}, one year out, the
   same as the cookie, and the cookie's value is AGE_POLICY. Raising
   AGE_POLICY (when the gate's wording changes what somebody agreed to) makes
   every earlier answer ask again. A stored value that is not that shape, is
   for another policy, has passed its day, or claims a day more than a year
   and a bit away (a clock set back, or a value typed in) is dropped and the
   gate asks. MIGRATION: the old bare "1" is honoured only while the old
   cookie still is, since the cookie is the copy that had a year on it; then
   it is restamped in the new shape. Without the cookie it is dropped.

   localStorage throws where the browser will not let this site use it
   (blocked site data, some private windows), and setItem throws when the
   store is full. Each of those catches says so in its braces: the cookie is
   the answer the gate reads last, so a store that cannot be used is read as
   one with nothing in it and nothing else is lost (#2736). */
var AGE_KEY = 'tw-age-18';
var AGE_POLICY = 1;
var AGE_DAYS = 365;
var AGE_DAY_MS = 86400000;
function ageCookie() {
  return new RegExp('(?:^|;\\s*)tw-age-18=' + AGE_POLICY + '(?:;|$)').test(document.cookie || '');
}
function ageStore(until) {
  try { localStorage.setItem(AGE_KEY, JSON.stringify({ v: AGE_POLICY, until: until })); }
  catch (e) { /* blocked or full: the cookie written beside it holds the answer */ }
}
function ageOk() {
  var now = Date.now(), raw = null;
  try { raw = localStorage.getItem(AGE_KEY); }
  catch (e) { /* blocked: read as nothing stored, and the cookie decides */ }
  if (raw !== null) {
    var rec = null;
    try { rec = JSON.parse(raw); }
    catch (e) { /* not JSON, so not a value this page wrote: dropped below */ }
    if (rec && typeof rec === 'object' && rec.v === AGE_POLICY && typeof rec.until === 'number' &&
        rec.until > now && rec.until <= now + (AGE_DAYS + 2) * AGE_DAY_MS) return true;
    if (raw === '1' && ageCookie()) { ageStore(now + AGE_DAYS * AGE_DAY_MS); return true; }
    // getItem just answered, so the store can be used and this does not throw.
    localStorage.removeItem(AGE_KEY);
  }
  return ageCookie();
}
function ageRemember() {
  ageStore(Date.now() + AGE_DAYS * AGE_DAY_MS);
  var exp = new Date(Date.now() + AGE_DAYS * AGE_DAY_MS);
  document.cookie = 'tw-age-18=' + AGE_POLICY + '; path=/; expires=' + exp.toUTCString() + '; SameSite=Lax' +
    (location.protocol === 'https:' ? '; Secure' : '');
}
// The gate's button, on the gate the site sent.
function bindAgeGate() {
  var yes = document.getElementById('ageYes');
  if (yes) {
    yes.addEventListener('click', function () {
      ageRemember();
      location.reload();
    });
    yes.focus();
  }
}

if (AGE_PAGES[here] && document.getElementById('ageGate')) {
  /* The site sent the age gate in place of /downloads or /join (#4330,
     #5624), so nothing here draws the page over it, which is what made both
     jump. The gate's button needs its click. And a browser that keeps the
     statement only in localStorage, because it will not keep the cookie, was
     sent the gate the site could not know to leave out: that one asks for
     the page's body, the same body, and shows it. */
  if (ageOk()) {
    request(here === '/downloads' ? '/api/downloads' : '/api/page' + here)
      .then(function (r) { if (!r.ok) throw 0; return r.json(); })
      .then(function (d) { show(d.html); jumpToHash(); })
      .catch(function () { pageFailed(here === '/downloads' ? 'Download' : 'How to join'); });
  } else {
    bindAgeGate();
  }
} else if (PAGES[here] && document.getElementById('pagebody').children.length) {
  /* The server sent this page with its words already in it (entry 247), so
     there is nothing to fetch. The browser finds /world#accord on its own
     now; this is for a fold it has to open, and the reflow once the fonts
     land. */
  bindPage();
  jumpToHash();
  // The issue board changes while somebody reads the list of what is broken.
  if (here === '/known') keepUp('/api/page/known', null, function (d) {
    var pick = document.getElementById('kserver'), was = pick ? pick.value : '';
    var open = Array.prototype.map.call(document.querySelectorAll('.issue details[open] h2'), function (h) { return h.textContent; });
    show(d.html);
    Array.prototype.forEach.call(document.querySelectorAll('.issue details'), function (row) {
      row.open = open.indexOf(row.querySelector('h2').textContent) >= 0;
    });
    pick = document.getElementById('kserver');
    if (pick && was) { pick.value = was; pick.onchange(); }
  });
} else if (PAGES[here]) {
  /* Only for a page that came without its body, which is a server.js that
     has not been restarted since this file went up. html is the server's
     render; one that old sends only the markdown, and the words are still
     worth showing unformatted for the minute that lasts. */
  request('/api/page/' + here.slice(1))
    .then(function (r) { if (!r.ok) throw 0; return r.json(); })
    .then(function (d) {
      show(d.html || '<pre class="pre-wrap">' + esc(d.md) + '</pre>');
      /* /world#accord is linked from the footer and from the world page
         itself. The anchor it points at is inside the markdown, which is
         fetched after the browser has already given up looking for it, so the
         link landed at the top of a very long page every time. Scroll to it
         once the body is actually on the page. */
      jumpToHash();
    })
    .catch(function () { show('<h1>Not here</h1><p>That page does not exist yet.</p>'); });
} else if (here === '/roadmap') {
  request('/api/roadmap').then(function (r) { return r.json(); }).then(function (b) {
    drawRoadmap(b);
    keepUp('/api/roadmap', b, drawRoadmap);
  }).catch(function () { pageFailed('Roadmap'); });
} else if (here === '/news') {
  request('/api/releases').then(function (r) { return r.json(); }).then(function (d) {
    drawNews(d);
    keepUp('/api/releases', d, drawNews);
  }).catch(function () { pageFailed('Every release'); });
} else if (here === '/gallery') {
  /* Public approved shots and a themed submit form for signed-in members.
     Staff Accept and Delete live on the hub Gallery page.
     Public report is the per-image flag on live shots; bug reports go to Inbox. */
  /* The pictures are drawn as soon as /api/public answers, and drawn again
     with the Send and Report parts once /api/gallery/who has said who is
     asking (#1096). They used to wait for both, so a signed in visitor saw
     nothing while the site asked Discord who they were. */
  var galData = null, galWho = null, galleryOrder = 'newest', galFirst = null;
  request('/api/gallery/who', { credentials: 'same-origin' })
    .then(function (r) { return r.json(); })
    .catch(function () { return {}; })
    .then(function (w) { galWho = w || {}; if (galData) drawGallery(); });
  publicData().then(function (r) { return r.json(); }).then(function (d) {
    galData = d || {};
    drawGallery();
  }).catch(function () { pageFailed('From the world'); });
  function drawGallery() {
    var d = galData;
    var waiting = !galWho;
    var who = galWho || {};
    var shots = d.gallery || [];
    var out = '<h1>From the world</h1>';

    if (who.canSubmit) {
      /* The size is named by Choose pictures with aria-describedby (#4389). A
         description is asked for each picture once it is chosen, in its own
         row (showPicked, below). */
      out += '<div class="card gal-box" id="galSubmit"><h2>Send a picture</h2><div class="form">' +
        '<span class="lbl">Pictures</span><div class="row">' +
        '<input type="file" id="galFile" accept=".png,.jpg,.jpeg,.webp,.gif,image/*" multiple tabindex="-1" aria-hidden="true">' +
        '<button class="btn" type="button" aria-describedby="galFileName galKinds" id="galPick">Choose pictures</button>' +
        '<span class="dim" id="galFileName">No file chosen</span>' +
        '<span class="faint" id="galKinds">Pictures up to 25 MB</span></div>' +
        '<ul class="gal-chosen" id="galChosen" hidden></ul>' +
        '<label class="lbl" for="galBy">By</label>' +
        '<select class="in" id="galBy">' + (who.credits || []).map(function (name) { return '<option value="' + esc(name) + '">' + esc(name) + '</option>'; }).join('') + '</select>' +
        '<label class="lbl" for="galNote">Note <span class="faint">optional</span></label>' +
        '<input class="in" type="text" id="galNote" maxlength="300" placeholder="a short note for staff">' +
        '<div class="row wide"><button class="btn first" type="button" id="galSend">Send pictures</button>' +
        '<span class="faint"><a href="/terms">Submission terms</a> &middot; <a href="/privacy">Privacy</a></span></div>' +
        // On the page from the start and empty, never hidden (#4389, rSaid says why).
        '<p class="said wide" id="galSaid" role="status" aria-live="polite"></p>' +
        '</div></div>';
    } else if (waiting) {
      out += '<div class="card"><span class="dim">Checking who you are.</span></div>';
    } else if (who.signed && who.asked === false) {
      out += '<div class="card"><span>Discord did not answer just now, so sending a picture has to wait. Try again in a minute.</span></div>';
    } else if (who.signed) {
      out += '<div class="card"><span>Your Discord account has no role that can send pictures yet.</span></div>';
    } else {
      out += '<div class="card"><div class="row"><span class="grow">Sign in with Discord to send a picture.</span>' +
        '<a class="btn dsc" href="/auth/discord?back=' + encodeURIComponent('/gallery') + '">Sign in with Discord</a></div></div>';
    }

    // What a picture is called where it has no words of its own.
    function describe(g) { return g.alt || 'Skyrim scene shared by ' + (g.by || 'the Thornswood community'); }
    function moving(g) { return /\.(mp4|webm)$/i.test(g.name || ''); }
    function galleryCards(items, start) {
      return items.map(function (g, k) {
        var description = esc(describe(g)), at = (start || 0) + k;
        /* Named for its picture (#4389): every card's button said only its one
           word, so a screen reader's list of buttons was the same word down
           the page. Its place goes in too, so two of one person's pictures
           are told apart, and the name starts with the word it shows. */
        var open = ' data-galopen="' + at + '" aria-label="Open picture ' + (at + 1) + ', ' + description + '"';
        return '<div class="shot">' + (moving(g)
          ? '<div class="pic"><video controls preload="metadata" aria-label="' + description + '"><source src="' + esc(g.url) + '"></video></div>'
          : '<button class="pic" type="button" tabindex="-1" aria-hidden="true" data-galopen="' + at + '"><img src="' + esc(g.url) + '"' +
            // Its smaller copies (#3218). A card is a column of a grid at
            // least 230 wide: one column on a phone, then about a third.
            (g.srcset ? ' srcset="' + esc(g.srcset) + '" sizes="(max-width: 38em) calc(100vw - 2.5rem), 23rem"' : '') +
            ' alt="' + description + '" loading="lazy"></button>') +
          '<div class="cap"><span class="grow">' + (g.alt ? '<b>' + esc(g.alt) + '</b>' : '') + (g.by ? 'By ' + esc(g.by) : '') + '</span>' +
          '<button class="lnk" type="button"' + open + '>Open</button></div></div>';
      }).join('');
    }
    function counted(n) { return n + (n === 1 ? ' picture' : ' pictures'); }
    out += '<div class="row"><span class="dim grow" id="galTotal">' + counted(d.galleryTotal || shots.length) + '</span><label class="sr" for="pubGalleryOrder">Sort</label>' +
      '<select class="in" id="pubGalleryOrder"><option value="newest"' + (galleryOrder === 'newest' ? ' selected' : '') + '>Newest first</option><option value="oldest"' + (galleryOrder === 'oldest' ? ' selected' : '') + '>Oldest first</option></select></div>';
    out += '<div class="shots" id="galleryCards">' + galleryCards(shots, 0) + '</div>';
    out += '<div class="row"><button class="btn" type="button" id="galMore"' + (d.galleryNext == null ? ' hidden' : '') + '>Load more pictures</button>' +
      '<span class="dim" id="galMoreStatus" role="status" aria-live="polite"></span></div>' +
      // One picture, whole, with Report for somebody signed in.
      '<dialog class="sheet big" id="shotBox" aria-labelledby="shotTitle"><div id="shotPic"></div>' +
      '<div class="row"><span class="grow"><b id="shotTitle"></b> <span class="dim" id="shotBy"></span></span>' +
      '<button class="btn" type="button" id="shotReport" hidden>Report</button>' +
      '<button class="btn first" type="button" id="shotClose">Close</button></div>' +
      '<form class="row" id="shotWhy" hidden><label class="lbl" for="shotReason">Why</label>' +
      '<input class="in grow" id="shotReason" type="text" maxlength="300" required>' +
      '<button class="btn" type="submit" id="shotSend">Send report</button></form>' +
      // What became of a report that did not go (#4407), in the popup from
      // the start and empty, as rSaid is, so it is read out when it is filled.
      '<p class="said" id="shotSaid" role="status" aria-live="polite"></p></dialog>';
    show(out);
    var more = document.getElementById('galMore');
    var sort = document.getElementById('pubGalleryOrder');
    // Put the first pictures of an order on the page, from the site.
    function firstPage(order) {
      return request('/api/gallery?offset=0&order=' + order).then(function (r) { return r.json(); }).then(function (page) {
        galleryOrder = order;
        d.gallery = page.gallery || []; d.galleryNext = page.next; d.galleryTotal = page.total;
        document.getElementById('galleryCards').innerHTML = galleryCards(d.gallery, 0);
        document.getElementById('galTotal').textContent = counted(page.total || d.gallery.length);
        if (more) more.hidden = page.next == null;
      });
    }
    galFirst = firstPage;
    if (sort) sort.addEventListener('change', function () {
      sort.disabled = true; if (more) more.disabled = true;
      firstPage(sort.value).catch(function () { sort.value = galleryOrder; document.getElementById('galMoreStatus').textContent = 'Could not sort the gallery.'; })
      .then(function () { sort.disabled = false; if (more) more.disabled = false; });
    });
    if (more) more.addEventListener('click', function () {
      if (more.disabled || d.galleryNext == null) return;
      more.disabled = true; if (sort) sort.disabled = true; more.textContent = 'Loading pictures';
      request('/api/gallery?offset=' + d.galleryNext + '&order=' + galleryOrder).then(function (r) { return r.json(); }).then(function (page) {
        var before = galData.gallery.length;
        galData.gallery = galData.gallery.concat(page.gallery || []);
        galData.galleryNext = page.next;
        document.getElementById('galleryCards').insertAdjacentHTML('beforeend', galleryCards(page.gallery || [], before));
        more.disabled = false; if (sort) sort.disabled = false; more.textContent = 'Load more pictures';
        var status = document.getElementById('galMoreStatus');
        status.textContent = 'Loaded ' + (page.gallery || []).length + ' more pictures.';
        if (page.next === null || page.next === undefined) {
          more.hidden = true; status.tabIndex = -1; status.focus();
        }
      }).catch(function () {
        more.disabled = false; if (sort) sort.disabled = false; more.textContent = 'Load more pictures';
        document.getElementById('galMoreStatus').textContent = 'Could not load more pictures. Try again.';
      });
    });

    function said(msg, bad) {
      var el = document.getElementById('galSaid');
      if (!el) return;
      el.textContent = msg;
      el.classList.toggle('bad', !!bad);
    }

    var f = document.getElementById('galFile');
    var pick = document.getElementById('galPick');
    var nameEl = document.getElementById('galFileName');
    var chosenEl = document.getElementById('galChosen');
    var box = document.getElementById('galSubmit');
    var picked = [];
    // Each chosen picture's description, by its file (#4575).
    var altOf = new WeakMap();
    var previewUrls = [];

    function clearPreviews() {
      // revokeObjectURL does not throw, even for a URL already revoked.
      previewUrls.forEach(function (u) { URL.revokeObjectURL(u); });
      previewUrls = [];
    }

    // A file's size, to one place under ten.
    function fmtSize(n) {
      if (n < 1024) return n + ' B';
      var big = n >= 1024 * 1024, v = n / (big ? 1024 * 1024 : 1024);
      return (v < 10 ? v.toFixed(1) : Math.round(v)) + (big ? ' MB' : ' KB');
    }

    function showPicked() {
      if (!nameEl) return;
      if (!picked.length) nameEl.textContent = 'No file chosen';
      else if (picked.length === 1) nameEl.textContent = picked[0].name;
      else nameEl.textContent = picked.length + ' files chosen';

      if (!chosenEl) return;
      clearPreviews();
      chosenEl.innerHTML = '';
      if (!picked.length) {
        chosenEl.hidden = true;
        return;
      }
      chosenEl.hidden = false;
      picked.forEach(function (file, idx) {
        var li = document.createElement('li');
        var thumb = document.createElement('div');
        thumb.className = 'thumb';
        if (/^image\//.test(file.type || '') ||
            /\.(png|jpe?g|webp|gif)$/i.test(file.name || '')) {
          var img = document.createElement('img');
          var url = URL.createObjectURL(file);
          previewUrls.push(url);
          img.src = url;
          // This local preview repeats the filename beside it, so it is decorative by design.
          img.alt = '';
          thumb.appendChild(img);
        }
        var nm = document.createElement('span');
        nm.textContent = file.name || 'picture';
        thumb.appendChild(nm);
        var size = document.createElement('small');
        size.textContent = fmtSize(file.size);
        thumb.appendChild(size);

        /* What the picture shows (#4575): required, one box for each
           picture, since it is that picture's alt text once staff put it
           up. The rule is the site's own (galleryAlt in lib/uploads.js),
           which refuses the picture without one. */
        var altBox = document.createElement('input');
        altBox.type = 'text';
        altBox.className = 'in';
        altBox.id = 'galAlt' + idx;
        altBox.maxLength = 200;
        altBox.required = true;
        altBox.setAttribute('aria-label', 'Description of ' + (file.name || 'picture'));
        altBox.placeholder = 'Description: what it shows';
        altBox.value = altOf.get(file) || '';
        altBox.addEventListener('input', function () { altOf.set(file, altBox.value); });

        var rm = document.createElement('button');
        rm.className = 'lnk';
        rm.type = 'button';
        rm.setAttribute('aria-label', 'Remove ' + (file.name || 'picture'));
        rm.textContent = 'Remove';
        rm.addEventListener('click', function (e) {
          e.preventDefault();
          e.stopPropagation();
          picked.splice(idx, 1);
          if (f) f.value = '';
          showPicked();
        });

        li.appendChild(thumb);
        li.appendChild(altBox);
        li.appendChild(rm);
        chosenEl.appendChild(li);
      });
    }

    function takeFiles(list) {
      var add = Array.prototype.slice.call(list || []).filter(function (file) {
        if (!file) return false;
        if (/^image\//.test(file.type || '')) return true;
        return /\.(png|jpe?g|webp|gif)$/i.test(file.name || '');
      });
      if (!add.length) return;
      picked = picked.concat(add);
      showPicked();
    }

    if (pick && f) {
      pick.addEventListener('click', function () { f.click(); });
      f.addEventListener('change', function () {
        picked = Array.prototype.slice.call((f.files && f.files) || []);
        showPicked();
      });
    }

    if (box) {
      ['dragenter', 'dragover'].forEach(function (ev) {
        box.addEventListener(ev, function (e) {
          e.preventDefault(); e.stopPropagation();
          box.classList.add('drag');
        });
      });
      ['dragleave', 'drop'].forEach(function (ev) {
        box.addEventListener(ev, function (e) {
          e.preventDefault(); e.stopPropagation();
          if (ev === 'dragleave') box.classList.remove('drag');
        });
      });
      box.addEventListener('drop', function (e) {
        box.classList.remove('drag');
        var dt = e.dataTransfer;
        if (dt && dt.files && dt.files.length) takeFiles(dt.files);
      });
    }

    var send = document.getElementById('galSend');
    if (send) {
      send.addEventListener('click', function () {
        if (send.disabled) return;
        var list = picked.length ? picked.slice() :
          (f && f.files ? Array.prototype.slice.call(f.files) : []);
        if (!list.length) { said('Choose a picture first.', true); return; }
        // Every picture needs its description before any goes (#4575).
        var alts = [];
        for (var a = 0; a < list.length; a++) {
          var text = String(altOf.get(list[a]) || '').replace(/[\u0000-\u001f\u007f-\u009f]/g, ' ').trim();
          if (!text) {
            said((list[a].name || 'Each picture') + ' needs a description.', true);
            var empty = document.getElementById('galAlt' + a);
            if (empty) empty.focus();
            return;
          }
          alts.push(text);
        }
        var by = (document.getElementById('galBy').value || '').trim();
        var note = (document.getElementById('galNote').value || '').trim();
        send.disabled = true; send.textContent = 'Sending';
        // One request per file, in order. The submit door writes gallery-pending.json
        // as read-modify-write, so parallel posts could drop an entry.
        var i = 0, names = [], fail = null, copyBad = '';
        function next() {
          if (fail || i >= list.length) {
            if (fail) said(fail, true);
            else {
              said((names.length === 1
                ? 'Sent. Waiting for staff.'
                : ('Sent ' + names.length + '. Waiting for staff.')) +
                (copyBad ? ' ' + copyBad : ''));
              picked = [];
              if (f) f.value = '';
              showPicked();
            }
            send.disabled = false; send.textContent = 'Send pictures';
            return;
          }
          var sent, alt = alts[i];
          preparePicture(list[i++]).then(function (file) {
            sent = file;
            // Only its kind (#7890): the picture's own file name, such as a
            // phone's IMG_20261130_154212.jpg, says when it was taken, and the
            // site would put it in the saved file and the public link.
            var ext = (/\.[A-Za-z0-9]{1,10}$/.exec(file.name || '') || ['.png'])[0].toLowerCase();
            var q = '/api/gallery/submit?name=' + encodeURIComponent('shot' + ext) +
            '&alt=' + encodeURIComponent(alt) + '&credit=1' +
            (by ? '&by=' + encodeURIComponent(by) : '') +
            (note ? '&note=' + encodeURIComponent(note) : '');
            return request(q, { method: 'POST', credentials: 'same-origin',
            headers: { 'content-type': file.type || 'application/octet-stream' },
            body: file });
          })
            .then(function (r) { return r.json().then(function (j) { return { ok: r.ok, j: j }; }); })
            .then(function (x) {
              if (x.ok && x.j && x.j.ok) {
                names.push(x.j.name);
                // Then its smaller copies; one that does not go is said, and
                // the picture is still in.
                return sendCopies(sent, x.j.name).then(function (bad) {
                  if (bad && !copyBad) copyBad = bad;
                  next();
                });
              }
              else {
                fail = (x.j && (x.j.error || x.j.why)) || 'Could not send it.';
                if (names.length) fail = 'Sent ' + names.length + ', then stopped: ' + fail;
                next();
              }
            })
            .catch(function (e) {
              fail = e.message || 'Could not send it.';
              if (names.length) fail = 'Sent ' + names.length + ', then stopped: ' + fail;
              next();
            });
        }
        next();
      });
    }

    /* One picture in a popup, and Report in it. The popup is a dialog
       element: Escape, the focus and the page behind it are the browser's. */
    var popup = document.getElementById('shotBox'), openShot = null;
    var whyForm = document.getElementById('shotWhy'), report = document.getElementById('shotReport');
    var line = document.getElementById('shotSaid');
    function openPicture(at) {
      openShot = d.gallery[at];
      if (!openShot) return;
      document.getElementById('shotPic').innerHTML = moving(openShot)
        ? '<video class="full" controls src="' + esc(openShot.url) + '" aria-label="' + esc(describe(openShot)) + '"></video>'
        : '<img class="full" src="' + esc(openShot.url) + '" alt="' + esc(describe(openShot)) + '">';
      document.getElementById('shotTitle').textContent = openShot.alt || '';
      document.getElementById('shotBy').textContent = openShot.by ? 'By ' + openShot.by : '';
      report.hidden = !(who.signed || who.canSubmit);
      report.disabled = false; report.textContent = 'Report';
      whyForm.hidden = true; line.textContent = '';
      popup.showModal();
    }
    document.getElementById('galleryCards').addEventListener('click', function (e) {
      var b = e.target.closest('[data-galopen]');
      if (b) openPicture(Number(b.getAttribute('data-galopen')));
    });
    document.getElementById('shotClose').addEventListener('click', function () { popup.close(); });
    // A press on the dark around it closes it, and a video in it stops.
    popup.addEventListener('click', function (e) { if (e.target === popup) popup.close(); });
    popup.addEventListener('close', function () { document.getElementById('shotPic').innerHTML = ''; });
    report.addEventListener('click', function () {
      whyForm.hidden = false;
      document.getElementById('shotReason').value = '';
      document.getElementById('shotReason').focus();
    });
    whyForm.addEventListener('submit', function (e) {
      e.preventDefault();
      var button = document.getElementById('shotSend');
      /* What happened goes in the popup's line, never an alert (#4407). The
         site's own sentence when it says one; the page's when the answer is
         not one it can read or never came. */
      function told(words, bad) { button.disabled = false; line.classList.toggle('bad', !!bad); line.textContent = words; }
      button.disabled = true;
      line.textContent = '';
      request('/api/gallery/report', {
        method: 'POST', credentials: 'same-origin',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ name: openShot.name, why: document.getElementById('shotReason').value })
      }).then(function (r) {
          return r.json().then(function (j) { return { ok: r.ok, j: j || {} }; },
                               function () { return { ok: false, j: {} }; });
        })
        .then(function (x) {
          if (!x.ok) return told(x.j.error || 'The site could not take that report just now, so it was not sent. Try again in a minute.', true);
          told('Reported to staff.');
          whyForm.hidden = true; report.disabled = true; report.textContent = 'Reported';
        })
        .catch(function () { told('The site did not answer, so that report may not have gone. Try again in a minute.', true); });
    });
  }
  /* New pictures come in while the page is open: the count is asked each
     minute and the first pictures drawn again when it moved, but never under
     an open popup or over pictures somebody loaded by hand. */
  setInterval(function () {
    var popup = document.getElementById('shotBox');
    if (document.hidden || !galFirst || (popup && popup.open) || galData.gallery.length > 24) return;
    request('/api/gallery?offset=0&limit=1').then(function (r) { return r.json(); }).then(function (page) {
      if (page.total !== (galData.galleryTotal || galData.gallery.length)) return galFirst(galleryOrder);
    }).catch(function (e) { console.warn('Could not refresh the gallery', e); });
  }, 60000);
} else if (here === '/report') {
  /* Open to anybody. Somebody whose install will not start cannot sign in to
     say so, and telling them to ask in Discord first is how a bug becomes
     nobody bothering. */
  show('<h1>Report a problem</h1>' +
    '<form id="rep" class="form">' +
    '<label class="lbl" for="rTitle">In one line</label><input class="in" id="rTitle" type="text" maxlength="200" required>' +
    '<label class="lbl top-label" for="rDetail">What happened</label><textarea class="in" id="rDetail" maxlength="8000"></textarea>' +
    '<label class="lbl" for="rBy">Your name <span class="faint">optional</span></label><input class="in" id="rBy" type="text" maxlength="40">' +
    // Off the page and out of the tab order, so a person never meets it and a
    // script that fills in every box does. The site keeps nothing that comes
    // back with it filled in.
    '<div aria-hidden="true" class="hp-trap"><label for="rHome">Leave this empty</label>' +
      '<input id="rHome" name="homepage" type="text" tabindex="-1" ' +
      'autocomplete="off"></div>' +
    '<label class="check wide"><input type="checkbox" id="rIdea"> This is an idea, not a fault</label>' +
    /* Reporting a person (#414). Never anonymous: the site keeps it against
       the Discord account that sent it, so this half asks for a sign in and
       the server refuses it without one. */
    '<div class="row wide"><label class="check"><input type="checkbox" id="rPerson" aria-describedby="rSign rNo"> This is about a person, not the game</label>' +
      '<span id="rSign" class="faint" hidden>Needs a sign in. <a href="/auth/discord?back=/report">Sign in with Discord</a></span>' +
      '<span id="rNo" class="faint" hidden></span></div>' +
    '<label class="lbl" for="rWho" id="rWhoLabel" hidden>Who</label>' +
    '<input class="in" id="rWho" type="text" maxlength="60" placeholder="their character or Discord name" hidden>' +
    // Cloudflare Turnstile's check that a person is sending it (#3216),
    // drawn here when the site has a key for it.
    '<div id="rCheck" class="ts-check wide" hidden></div>' +
    '<div class="row wide"><button class="btn first" type="submit">Send report</button>' +
    /* On the page from the start and empty, never hidden (#4389). It was
       hidden until the first message, and unhidden and filled in the same
       moment: a live region that is not in the accessibility tree when its
       words change is not read, so the first message often went unsaid. */
    '<span id="rSaid" class="said" role="status" aria-live="polite"></span></div>' +
    '</form>' +
    '<div class="row faint"><a href="/known">Known issues</a><span>&middot;</span><a href="/privacy">Privacy</a><span>&middot; In the game: /report</span></div>');
  var form = document.getElementById('rep');
  /* Turnstile (#3216). The site says whether the check is on and with which
     key; off, nothing is loaded from Cloudflare and the form is as it was.
     On, the widget's pass goes with the report, and a pass is good once, so
     the widget is drawn again after every answer. tsWanted is true while the
     check is on and has not given a pass yet. */
  var tsWanted = false, tsToken = '', tsWidget = null;
  function tsReset() {
    tsToken = '';
    if (tsWidget !== null && window.turnstile) window.turnstile.reset(tsWidget);
  }
  request('/api/report/form').then(function (r) { return r.json(); }).then(function (d) {
    var key = d && d.turnstile;
    if (!key) return;
    tsWanted = true;
    var box = document.getElementById('rCheck');
    box.hidden = false;
    var s = document.createElement('script');
    s.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
    s.async = true;
    s.onload = function () {
      tsWidget = window.turnstile.render(box, {
        sitekey: key, action: 'report', theme: 'dark',
        callback: function (t) { tsToken = t; },
        'expired-callback': function () { tsToken = ''; },
        'error-callback': function () { tsToken = ''; }
      });
    };
    s.onerror = function () {
      box.textContent = 'The check that you are a person could not load, so this form cannot send. ' +
        'Something in this browser may be blocking challenges.cloudflare.com.';
    };
    document.head.appendChild(s);
  }).catch(function () { /* the form still sends; the site says if it needed the check */ });
  /* Who is asking, told apart (#1097): not signed in gets the sign in link;
     signed in but not let in, banned, or Discord not answering gets the
     site's own sentence (personSays, what /api/report would answer) and no
     link, because they are signed in already. letIn is null until the site
     answers, and the button waits for it. */
  var letIn = null, personSays = '', personInvite = '', needsSignIn = true;
  request('/api/gallery/who', { credentials: 'same-origin' })
    .then(function (r) { return r.json(); })
    .then(function (d) {
      d = d || {};
      letIn = !d.personWhy;
      needsSignIn = d.personWhy === 'sign in';
      personSays = d.personSays || '';
      // An account not in the Discord is given the way in (#4937).
      personInvite = /^https:\/\//.test(d.personInvite || '') ? d.personInvite : '';
      personBox();
    })
    .catch(function () { letIn = false; personBox(); });
  function personBox() {
    var on = document.getElementById('rPerson').checked;
    var sign = document.getElementById('rSign');
    var no = document.getElementById('rNo');
    document.getElementById('rWho').hidden = document.getElementById('rWhoLabel').hidden = !on;
    sign.hidden = !on || letIn !== false || !needsSignIn;
    no.hidden = !on || letIn !== false || needsSignIn || !personSays;
    no.textContent = personSays;
    if (personInvite) {
      var join = document.createElement('a');
      join.href = personInvite;
      join.target = '_blank';
      join.rel = 'noopener';
      join.textContent = 'Join the Discord';
      no.appendChild(document.createTextNode(' '));
      no.appendChild(join);
    }
    document.getElementById('rIdea').disabled = on;
    form.querySelector('button').disabled = on && !letIn;
  }
  document.getElementById('rPerson').addEventListener('change', personBox);
  form.addEventListener('submit', function (e) {
    e.preventDefault();
    var said = document.getElementById('rSaid');
    var btn = form.querySelector('button');
    if (btn.disabled) return;
    // Said at once, on the button and under it, so a press never looks like
    // nothing happened (#467). The site answers inside a second; if nothing
    // has come back in fifteen, the page stops waiting and says so rather
    // than leaving the button grey.
    btn.disabled = true;
    btn.textContent = 'Sending';
    said.classList.remove('bad');
    said.textContent = 'Sending it.';
    var ctl = window.AbortController ? new AbortController() : null;
    var gaveUp = false;
    var timer = setTimeout(function () { gaveUp = true; if (ctl) ctl.abort(); }, 15000);
    function finish(text, sent) {
      clearTimeout(timer);
      said.classList.toggle('bad', !sent);
      said.textContent = text;
      btn.textContent = 'Send report';
      btn.disabled = false;
      personBox();
    }
    if (tsWanted && !tsToken) {
      finish('Wait for the tick under the form, then send it again.');
      return;
    }
    var aboutPerson = document.getElementById('rPerson').checked;
    request('/api/report', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      credentials: 'same-origin', signal: ctl ? ctl.signal : undefined,
      body: JSON.stringify({
        title:  document.getElementById('rTitle').value,
        detail: document.getElementById('rDetail').value,
        by:     document.getElementById('rBy').value,
        homepage: document.getElementById('rHome').value,
        about:  aboutPerson ? document.getElementById('rWho').value : '',
        turnstile: tsToken,
        kind:   aboutPerson ? 'report'
              : (document.getElementById('rIdea').checked ? 'idea' : 'bug')
      })
    }).then(function (r) {
        // An answer that is not JSON (a proxy's error page) still ends here
        // with a message, not in the catch with the button left waiting.
        return r.json().catch(function () { return {}; })
          .then(function (j) { return { ok: r.ok, j: j || {} }; });
      })
      .then(function (res) {
        tsReset();
        if (res.ok) {
          form.querySelectorAll('input, textarea').forEach(function (i) {
            if (i.type === 'checkbox') { i.checked = false; } else { i.value = ''; }
          });
          finish(aboutPerson
            ? 'Sent to staff, and to nobody else.' : 'Sent.', true);
        } else {
          finish(res.j.error || 'That did not send. Try again in a minute.');
        }
      }).catch(function () {
        tsReset();
        finish(gaveUp
          ? 'No answer from the site after fifteen seconds, so it may not have gone. Try again in a minute.'
          : 'That did not send. Try again in a minute.');
      });
  });
}

// ==== thornswood lore pick ====
/* The lore line under The World, picked again in the browser (#5978). The
   site picks one each time it serves a page (#3147), but Cloudflare keeps the
   public pages for five minutes (#5190), so everybody got the same line until
   the copy ran out. /api/public hands out every line, so the pick is made
   here, once a page load; the server's pick stays for a page whose script
   never runs. The quote is under the fold, so the swap is not seen. */
function pickLoreLine(lore, pick) {
  var q = document.getElementById('loreLine');
  var list = Array.isArray(lore) ? lore : [];
  if (!q || !list.length) return;
  var one = list[Math.min(list.length - 1, Math.floor(pick * list.length))];
  if (!one || !one.text) return;
  q.textContent = String(one.text);
  if (one.from) {
    var c = document.createElement('cite');
    c.textContent = String(one.from);
    q.appendChild(c);
  }
  q.hidden = false;
}
// ==== end thornswood lore pick ====

/* The chips under the painting, from /api/public: whether Main is up, and how
   many are in it out of every seat, the staff seats too (Patrick, 12 Oct: "of
   30"). Full comes before every seat is taken, since the last ones are kept
   for the staff roles, so it says how many those are and how many wait
   (#481). With nobody in, Patrick's own line says how to get in (#884). */
function paintStatus(d) {
  var dot = document.getElementById('dot'), t = document.getElementById('livetext');
  var n = document.getElementById('figOnline'), full = document.getElementById('figFull');
  var empty = document.getElementById('figEmpty');
  if (!dot || !t) return;
  var s = d.status || {}, on = s.online || 0, max = s.max > 0 ? s.max : 0;
  dot.className = s.up ? 'dot on' : 'dot';
  t.textContent = s.up ? 'Main online' : 'Main offline';
  if (n) {
    n.textContent = max >= on && max ? on + ' of ' + max : String(on);
    document.getElementById('figOnlineWrap').hidden = !s.up || !on;
  }
  if (full) {
    full.hidden = !(s.up && (s.full === true || (max && on >= max)));
    full.textContent = 'Full' + (max > on ? ', ' + (max - on) + (max - on === 1 ? ' seat' : ' seats') + ' kept for staff' : '') +
      (s.line > 0 ? ', ' + s.line + ' waiting' : '');
  }
  if (empty) {
    empty.hidden = !s.up || on > 0;
    // The one switch (#428), the same wording /join has under it. Built from
    // nodes, not markup.
    empty.textContent = 'The world is open, ';
    var apply = document.createElement('a');
    apply.href = '/join';
    apply.textContent = d.open === true ? 'come into the Discord and play!' : 'apply to be an alpha playtester in the Discord!';
    empty.appendChild(apply);
  }
}

// The status could not be asked: say so rather than keep a line that may no
// longer be true.
function statusUnknown() {
  var t = document.getElementById('livetext'), dot = document.getElementById('dot');
  if (t) t.textContent = 'Main: no answer';
  if (dot) dot.className = 'dot';
  ['figOnlineWrap', 'figFull', 'figEmpty'].forEach(function (id) {
    var chip = document.getElementById(id);
    if (chip) chip.hidden = true;
  });
}
function drawRoadmap(b) {
  var out = '<h1>Roadmap</h1>', any = false;
  // Every section is drawn, in its order, none filtered by name (#2560: a
  // Done filter here once kept finished work off the page). Which lanes
  // there are is the bot's to say, and since 26 Oct it writes no Done.
  // roadmapBody in site/lib/written.js writes the same page.
  (b.sections || []).forEach(function (sec) {
    var cols = sec.columns || [], rows = sec.rows || [];
    if (!rows.length) return;
    any = true;
    out += '<section class="lane"><h2>' + esc(sec.name) + '</h2><div class="rows">';
    rows.forEach(function (r) {
      var c = r.cells || {};
      var title = cols[0] ? (c[cols[0].id] || '') : '';
      var rest = cols.slice(1).map(function (col) { return c[col.id]; })
                     .filter(Boolean).join(' \u00b7 ');
      out += '<div class="r"><b>' + esc(title) + '</b>' +
             (rest ? '<span>' + esc(rest) + '</span>' : '') + '</div>';
    });
    out += '</div></section>';
  });
  // Built from the issue board by the bot (#3140): a roadmap it could not
  // read is said, never drawn as an empty one, and an empty one is said in
  // the server's words, so the page says the same however it was drawn (#4446).
  if (b.unread) out += '<p>The roadmap could not be read from the issue board just now. Try again in a few minutes.</p>';
  else if (!any) out += '<p>No upcoming work is listed here yet. See <a href="/known">known issues</a> for current limits.</p>';
  if (b.at) out += '<p class="faint">Read from the issue board ' + esc(b.at) + '.</p>';
  show(out);
}
/* A release's day as people say it, "16 Dec 2026", or "16 Dec" on the front
   page. The date comes as "12-16-2026 1:05 PM" (news.js); anything else is
   shown as it came. */
function newsDay(date, year) {
  var m = /^(\d{1,2})-(\d{1,2})-(\d{4})\b/.exec(String(date || ''));
  var month = m && ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][m[1] - 1];
  return month ? Number(m[2]) + ' ' + month + (year ? ' ' + m[3] : '') : String(date || '');
}
function drawNews(d) {
  var out = '<h1>Every release</h1>';
  if (d.launcher) out += '<p>Launcher <b>' + esc(d.launcher) + '</b> is current.</p>';
  out += '<div id="newsAll">';
  if (!(d.news || []).length) out += '<p>No release notes are available yet.</p>';
  (d.news || []).forEach(function (n) {
    /* An entry whose details were written as one line came through as a
       string, .map threw on it, and because the catch below sits on the same
       chain as this render, the page said it could not load when it had
       loaded fine. Take a list or a line. */
    var det = Array.isArray(n.details) ? n.details : (n.details ? [n.details] : []);
    out += '<article class="rel"><div class="when">' + esc(newsDay(n.date, true)) + '</div><div>' +
           '<h2>' + esc(n.title || '') + '</h2>' +
           (n.body ? '<p>' + esc(n.body) + '</p>' : '') +
           (det.length ? '<ul>' + det.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul>' : '') +
           (window.ThornswoodNewsPictures ? window.ThornswoodNewsPictures.list(n.images)
             : (n.images || []).map(function (i) { return '<p>' + esc(i.alt) + '</p>'; }).join('')) + '</div></article>';
  });
  show(out + '</div>');
}

/* Back to this page from another one shows it as it was left (#3218: the
   public pages are no longer no-store, so the browser keeps them in its back
   and forward cache). Everything on it holds still except who is in the
   world, which is asked again rather than shown from minutes ago. */
window.addEventListener('pageshow', function (e) {
  if (!e.persisted) return;
  request('/api/public?galleryLimit=24', { credentials:'same-origin' })
    .then(function (r) { return r.json(); })
    .then(paintStatus)
    .catch(statusUnknown);
});

/* Refresh the status without reloading the gallery or news. */
if (here === '/') {
  var statusPending = false;
  setInterval(function () {
    if (document.hidden || statusPending) return;
    statusPending = true;
    request('/api/public/status').then(function (r) { return r.json(); })
      .then(paintStatus).catch(function (e) { console.warn('Could not refresh online count', e); statusUnknown(); }).then(function () { statusPending = false; });
  }, 5000);
  keepUp('/api/releases', null, drawLately);
}
/* The three newest releases on the front page. */
function drawLately(d) {
  var rel = document.getElementById('releases');
  if (!rel) return;
  rel.innerHTML = (d.news || []).slice(0, 3).map(function (n) {
    return '<div class="rel"><div class="when">' + esc(newsDay(n.date, false)) + '</div><div class="what">' + esc(n.title || '') + '</div></div>';
  }).join('') || '<p class="dim">No releases yet.</p>';
}

/* The three live things on the front page, all of them honest about being
   empty rather than filled with something invented. */
publicData()
  .then(function(r){ return r.json(); })
  .then(function(d){
    /* The Patreon link is written into the markup, so it works before this
       fetch lands and if it never does. The config still wins when it says
       something different, which is the one place to change the address. */
    var patreon = document.getElementById('footPatreon');
    if (d.patreon && patreon) patreon.href = d.patreon;

    paintStatus(d);
    pickLoreLine(d.lines && d.lines.lore, Math.random());

    drawLately(d);

    // Home slideshow of approved public shots. Hidden until there is at least
    // one, because an empty carousel is worse than no band. Staff tools stay
    // on the hub; this only turns through what strangers already see.
    var show = document.getElementById('galleryShow');
    var dots = document.getElementById('galleryDots');
    var band = document.getElementById('gallerySection');
    var shots = (d.gallery || []).filter(function (shot) { return !/\.(mp4|webm)$/i.test(shot.name || ''); });
    if (show && band && shots.length) {
      band.hidden = false;
      startSlideshow(show, dots, shots,
        !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches));
    }
  })
  .catch(statusUnknown);

/*
  The front page's slideshow of approved public shots (#4127). Its own
  function so site\tests\test-4127-slideshow-a11y.js can run it on a stand-in
  page with a clock it turns by hand.

  It turns every 5 seconds unless something holds it: the pointer over it,
  focus anywhere in it or on its dots, or its pause button. Until #4127 only
  the pointer held it, so somebody tabbing through it watched it move under
  them, and nothing stopped it for good. An arrow or a dot press holds it
  for 8 seconds; each press clears the one before (two presses had left two
  timers, the first restarting it early), and when the 8 seconds end it
  turns again only if nothing else holds it (it had restarted with the
  pointer still on it). Reduced motion: it never turns, and offers no pause.

  The box is not a live region (home.html): it read every caption aloud
  at every turn, wherever a screen reader was. The open picture's dot
  carries aria-current.
*/
function startSlideshow(show, dots, shots, reduce) {
  var i = 0;
  /* Only the picture on show and the one after it are fetched (#3218).
     Every picture had its address from the start, and loading="lazy" did
     not hold the rest back: they are stacked in the same box, so all of
     them are "in view" once the box is, and scrolling down to it fetched
     every shot in the gallery at once, 5 MB on 21 Oct 2026. Lazy now, as
     the band is far below the first screen. */
  var viewport = document.createElement('div');
  viewport.className = 'gal-frames';
  show.appendChild(viewport);
  var frames = shots.map(function (s, n) {
    var img = document.createElement('img');
    img.alt = s.alt || 'Skyrim scene shared by ' + (s.by || 'the Thornswood community');
    img.loading = 'lazy';
    if (n === 0) img.className = 'on';
    viewport.appendChild(img);
    return img;
  });
  // A picture's smaller copies (#3218) are set with its address, so
  // neither is fetched early. The band is the page's width less its
  // margins, at most 75.5rem, and steps up with the page on a wide window.
  function fetchFrame(n) {
    var img = frames[n];
    if (!img || img.getAttribute('src')) return;
    if (shots[n].srcset) {
      img.sizes = '(max-width: 80em) calc(100vw - 2.5rem), (min-width: 140em) 94.5rem, (min-width: 108em) 85rem, 75.5rem';
      img.srcset = shots[n].srcset;
    }
    img.src = shots[n].url;
  }
  fetchFrame(0);
  fetchFrame(1 % shots.length);
  var cap = document.createElement('div');
  cap.className = 'gal-cap';
  function caption(s) { return [s.alt, s.by ? 'By ' + s.by : ''].filter(Boolean).join(' \u00b7 '); }
  cap.textContent = caption(shots[0]);
  show.appendChild(cap);
  if (shots.length > 1 && dots) {
    dots.hidden = false;
    shots.forEach(function (_s, n) {
      var b = document.createElement('button');
      b.type = 'button';
      b.setAttribute('aria-label', 'Picture ' + (n + 1));
      if (n === 0) { b.className = 'on'; b.setAttribute('aria-current', 'true'); }
      b.onclick = function () { userStep(n); };
      dots.appendChild(b);
    });
  }
  function go(n) {
    i = ((n % shots.length) + shots.length) % shots.length;
    fetchFrame(i);
    fetchFrame((i + 1) % shots.length);
    var imgs = show.querySelectorAll('img');
    for (var k = 0; k < imgs.length; k++) {
      imgs[k].className = k === i ? 'on' : '';
    }
    if (dots) {
      var bs = dots.querySelectorAll('button');
      for (var k = 0; k < bs.length; k++) {
        bs[k].className = k === i ? 'on' : '';
        if (k === i) bs[k].setAttribute('aria-current', 'true');
        else bs[k].removeAttribute('aria-current');
      }
    }
    cap.textContent = caption(shots[i]);
  }
  // What holds it. Each is its own, so one letting go never starts it
  // while another still holds it.
  var hovered = false, focused = false, stopped = false, stepped = null;
  var timer = null;
  function held() { return hovered || focused || stopped || stepped !== null; }
  function stopFlip() {
    if (timer) { clearInterval(timer); timer = null; }
  }
  function startFlip() {
    stopFlip();
    if (reduce || held() || shots.length < 2) return;
    timer = setInterval(function () { go((i + 1) % shots.length); }, 5000);
  }
  function userStep(n) {
    go(n);
    stopFlip();
    if (stepped !== null) clearTimeout(stepped);
    stepped = setTimeout(function () { stepped = null; startFlip(); }, 8000);
  }
  if (shots.length < 2) return;
  var prev = document.createElement('button');
  prev.type = 'button';
  prev.className = 'gal-nav gal-prev';
  prev.setAttribute('aria-label', 'Previous picture');
  prev.innerHTML = '&#8249;';
  prev.onclick = function () { userStep(i - 1); };
  var next = document.createElement('button');
  next.type = 'button';
  next.className = 'gal-nav gal-next';
  next.setAttribute('aria-label', 'Next picture');
  next.innerHTML = '&#8250;';
  next.onclick = function () { userStep(i + 1); };
  viewport.appendChild(prev);
  viewport.appendChild(next);
  if (!reduce) {
    var pause = document.createElement('button');
    pause.type = 'button';
    pause.className = 'gal-pause';
    var said = function () {
      pause.setAttribute('aria-label', stopped ? 'Play the slideshow' : 'Pause the slideshow');
      pause.innerHTML = stopped ? '&#9654;' : '&#10074;&#10074;';
    };
    said();
    pause.onclick = function () {
      stopped = !stopped;
      said();
      if (stopped) stopFlip(); else startFlip();
    };
    viewport.appendChild(pause);
  }
  show.addEventListener('mouseenter', function () { hovered = true; stopFlip(); });
  show.addEventListener('mouseleave', function () { hovered = false; startFlip(); });
  // Focus in the box or on its dots holds it; it lets go only when focus
  // goes somewhere that is neither.
  var within = function (el) { return !!el && (show.contains(el) || (!!dots && dots.contains(el))); };
  [show, dots].forEach(function (box) {
    if (!box) return;
    box.addEventListener('focusin', function () { focused = true; stopFlip(); });
    box.addEventListener('focusout', function (e) {
      if (within(e && e.relatedTarget)) return;
      focused = false;
      startFlip();
    });
  });
  startFlip();
}

function esc(s){ return String(s == null ? '' : s).replace(/[&<>"]/g, function(c){
  return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]; }); }

/* A Discord sign in that did not finish comes back to the page it began on
   with ?discord= and one of three words (#4406, the callback in
   site\lib\serve.js). The line goes in #signinSaid, which is in the page
   from the start, and the word comes out of the address so a reload or a
   shared link does not say it again. Only these three words are shown, and
   as text, never as markup. hub.js says the same three lines on its gate,
   and site\tests\test-4406-signin-failure-line.js holds the two equal. It is
   here with the code that runs as the page loads, not among the helpers
   above show(), which site\tests\test-site-front-resilience.js lifts and
   runs on their own. */
var SIGNIN_WORDS = {
  cancelled: 'You cancelled the Discord sign in, so you are still signed out. Sign in again whenever you are ready.',
  expired: 'That Discord sign in ran out of time before it finished. Sign in again to carry on.',
  failed: 'Discord could not sign you in just then. Give it a minute and try again.'
};
(function signinSaid() {
  // Most loads carry nothing after the ?, and then there is nothing to read.
  if (!location.search) return;
  var word = new URLSearchParams(location.search).get('discord');
  if (word === null) return;
  history.replaceState(null, '', location.pathname + location.hash);
  var line = document.getElementById('signinSaid');
  if (line && Object.prototype.hasOwnProperty.call(SIGNIN_WORDS, word)) line.textContent = SIGNIN_WORDS[word];
})();
