// test-gallery-ux.js
//
// Public gallery themed like the site, home link + slideshow, one staff Accept/Delete grid on the hub Gallery page.
// Hub member upload/list/reports UI removed; public send form and per-image
// report stay on /gallery.
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..', '..');
const HOME = path.join(ROOT, 'site', 'public', 'home.html');
const HUB = path.join(ROOT, 'site', 'public', 'index.html');
const CR = String.fromCharCode(13);

let pass = 0, fail = 0;
function yes(what, cond) {
  if (cond) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what); }
}

// Each page as it reaches the browser: its markup, its style and its script.
// The style and script moved out of the pages into home.css, home.js, hub.css
// and hub.js in #1479 (no inline style or script under the content security
// policy), so each page is read with its two files after it.
function pageOf(html, css, js) {
  return [html, css, js].map(function (f) {
    return fs.readFileSync(path.join(ROOT, 'site', 'public', f), 'utf8').split(CR).join('');
  }).join('\n');
}
const home = pageOf(path.basename(HOME), 'home.css', 'home.js');
const hub = pageOf(path.basename(HUB), 'hub.css', 'hub.js');
const launcherWindow = fs.readFileSync(path.join(ROOT, 'launcher', 'app', 'MainWindow.axaml'), 'utf8');
const galleryPicture = fs.readFileSync(path.join(ROOT, 'launcher', 'app', 'GalleryPicture.cs'), 'utf8');

// By its opening: #1585 gave the bar an aria-label.
const barA = home.indexOf('<nav class="top" id="nav"');
const barB = home.indexOf('</nav>', barA);
const bar = home.slice(barA, barB);
yes('top bar links to /gallery', /href="\/gallery">Gallery</.test(bar));
// The footer's headings are h2 since #1585 (heading order).
yes('footer Community links to /gallery',
    /<h2>Community<\/h2>\s*<a href="\/gallery">Gallery<\/a>/.test(home));

yes('home has gallery slideshow shell', /id="galleryShow"/.test(home));
yes('the homepage slideshow fits the entire picture inside its frame',
    /\.gal-show img\{[^}]*object-fit:contain/.test(home));
yes('the launcher displays the whole sharp picture over a blurred fill on Play',
    /<tw:GalleryPicture\b[^>]*x:Name="GalleryImage"/.test(launcherWindow) &&
    /<tw:GalleryPicture\b[^>]*x:Name="GalleryImageNext"/.test(launcherWindow) &&
    /backdrop = new Image[\s\S]*Stretch = Stretch\.UniformToFill,[\s\S]*Effect = new BlurEffect/.test(galleryPicture) &&
    /picture = new Image \{ Stretch = Stretch\.Uniform \}/.test(galleryPicture));
yes('the slideshow has a link to the gallery', /<section class="shown" id="gallerySection" hidden>\s*<div class="row"><h2 class="kick grow">From the world<\/h2><a href="\/gallery">Gallery /.test(home));
yes('landing build starts a rotating slideshow',
    /setInterval\(function \(\) \{ go\(\(i \+ 1\) % shots\.length\); \}, 5000\)/.test(home) &&
    /function startFlip\(\)/.test(home));
yes('slideshow respects reduced motion',
    /prefers-reduced-motion: reduce/.test(home) &&
    // held(): the pointer, focus, the pause button or a press's 8 seconds
    // (#4127), each its own, where one shared paused flag let a press's
    // timer start it under the pointer.
    /if \(reduce \|\| held\(\) \|\| shots\.length < 2\) return/.test(home));
yes('slideshow has themed prev next arrows',
    /gal-nav gal-prev/.test(home) && /gal-nav gal-next/.test(home) &&
    /\.gal-show \.gal-nav,\.gal-show \.gal-pause\{[^}]*border:1px solid var\(--line\)/.test(home) &&
    /\.gal-show \.gal-nav:hover,\.gal-show \.gal-pause:hover\{border-color:var\(--gold\)\}/.test(home) &&
    /aria-label', 'Previous picture'/.test(home) &&
    /aria-label', 'Next picture'/.test(home));
// Since #1585 a picture's alt is its own stored alt first, then who shared
// it, then the community, and never the bare words Gallery image.
yes('gallery cards use the picture\'s alt, By, or a descriptive fallback',
    /function describe\(g\) \{ return g\.alt \|\| 'Skyrim scene shared by ' \+ \(g\.by \|\| 'the Thornswood community'\); \}/.test(home) &&
    /description = esc\(describe\(g\)\)/.test(home) &&
    /alt="' \+ description \+ '"/.test(home));
yes('gallery slideshow uses the picture\'s alt, By, or a descriptive fallback',
    /img\.alt = s\.alt \|\| 'Skyrim scene shared by ' \+ \(s\.by \|\| 'the Thornswood community'\);/.test(home));
// #4575: a hub thumbnail is the picture's own description first, as the
// gallery's are, then who shared it, then where it sits.
yes('hub gallery thumbnails use the picture\'s alt, By or contextual fallback alts',
    /galPicture\(href, g\.name, g\.alt \|\| g\.by \|\| 'Waiting picture', 'pic'\)/.test(hub) &&
    /galPicture\(href, g\.name, g\.alt \|\| g\.by \|\| 'Live picture', 'pic'\)/.test(hub) &&
    /alt="' \+ esc\(words\) \+ '"/.test(hub));
yes('selected upload previews document their decorative empty alt',
    /decorative by design/.test(home) && /img\.alt = ''/.test(home));
yes('slideshow pauses on hover and arrow use',
    /mouseenter/.test(home) && /mouseleave/.test(home) &&
    /function userStep\(n\)/.test(home) && /stopFlip\(\)/.test(home));
yes('slideshow fills wrap width without max-height shrink',
    /\.gal-frames\{[^}]*aspect-ratio:16\/9;width:100%/.test(home) &&
    !/gal-show\{[^}]*max-height:480px/.test(home));
yes('the page is one centred column, 80rem wide at most (#9206, #10139)',
    /\.pgw\{width:min\(80rem,100%\);margin:0 auto/.test(home));

yes('the send form is a card like the rest of the page',
    /class="card gal-box" id="galSubmit"/.test(home) && /\.card\{[^}]*background:var\(--card\)/.test(home));

yes('public gallery keeps Send a picture for members',
    /id="galSubmit"/.test(home) && /Send a picture/.test(home));
yes('send form does not show Signed in as',
    !/Signed in as /.test((home.match(/id="galSubmit"[\s\S]{0,900}/) || [''])[0]));
yes('send form hides native file input and offers Choose pictures',
    /\.gal-box input\[type=file\]\{[^}]*clip:rect\(0,0,0,0\)/.test(home) &&
    /id="galPick">Choose pictures</.test(home) &&
    /id="galFileName">No file chosen</.test(home));
yes('chosen list is in the form, under Choose pictures',
    /id="galPick"[\s\S]{0,400}<ul class="gal-chosen" id="galChosen" hidden>/.test(home));
yes('chosen list shows thumbnail, filename, its description box and Remove',
    /thumb\.className = 'thumb'/.test(home) &&
    /nm\.textContent = file\.name/.test(home) &&
    /createObjectURL/.test(home) &&
    /li\.appendChild\(thumb\);\s*li\.appendChild\(altBox\);\s*li\.appendChild\(rm\);/.test(home) &&
    /textContent = 'Remove'/.test(home) &&
    /picked\.splice\(idx, 1\)/.test(home));
yes('empty and multi-file labels stay in sync',
    /No file chosen/.test(home) &&
    /files chosen/.test(home) &&
    /picked\.length === 1/.test(home));
yes('file input allows multi-select', /\smultiple[>\s]/.test(
    (home.match(/id="galFile"[^>]*>/) || [''])[0]));
yes('Choose files button opens the hidden input',
    /getElementById\('galPick'\)/.test(home) && /f\.click\(\)/.test(home));
yes('send walks each chosen file in order',
    /picked\.length \? picked\.slice\(\)/.test(home) &&
    /\/api\/gallery\/submit\?name=/.test(home));
yes('the whole form takes pictures dropped on it, and shows it while they are over it',
    /box = document\.getElementById\('galSubmit'\)/.test(home) &&
    /dataTransfer/.test(home) && /box\.classList\.add\('drag'\)/.test(home) &&
    /\.gal-box\.drag\{border-color:var\(--gold\)/.test(home));
yes('By and Note each have a label of their own, before Send',
    /<label class="lbl" for="galBy">By<\/label>'[\s\S]{0,80}<select class="in" id="galBy">/.test(home) &&
    /<label class="lbl" for="galNote">Note /.test(home) &&
    /id="galChosen"[\s\S]{0,200}galBy[\s\S]{0,500}galNote[\s\S]{0,300}galSend/.test(home));
yes('By and Note wear the form\'s own dark fields',
    /:root\{\s*color-scheme:dark/.test(home) && /(?:^|\n)\.in[,{][^}]*border:1px solid/.test(home) &&
    /placeholder="a short note for staff"/.test(home));

yes('public gallery keeps Report on the open picture (#9206)',
    /id="shotReport" hidden>Report</.test(home) && /report\.hidden = !\(who\.signed \|\| who\.canSubmit\)/.test(home));
yes('public gallery has no Waiting for approval queue',
    !/Waiting for approval/.test(home) && !/gal-pending/.test(home));
yes('public gallery has no Reports inbox',
    !/id="galReports"/.test(home) && !/gal-reports/.test(home));
yes('public gallery has no staff Delete on cards',
    !/data-galdel/.test(home));
yes('public gallery copy says staff tools are not here',
    /Staff Accept and Delete live on the hub Gallery page/.test(home));

yes('hub Gallery keeps one staff grid mount',
    /id="galgrid"/.test(hub) &&
    !/id="galqueue"/.test(hub) && !/id="gallive"/.test(hub) &&
    !/id="galreports"/.test(hub));
yes('hub Gallery has no member upload drop or uploaded list',
    !/Drop files here/.test(hub) && !/Nothing uploaded yet/.test(hub) && !/function sendAll/.test(hub));
yes('hub Gallery has no open-reports empty state',
    !/No open reports/.test(hub) && !/loadGalleryReports/.test(hub));
yes('hub still calls gallery pending API',
    /\/api\/gallery\/pending/.test(hub));
yes('hub Gallery no longer loads gallery reports API on this page',
    !/\/api\/gallery\/reports/.test(hub));
yes('hub Gallery has no dashed empty-state to public gallery and Inbox',
    !/Approved pictures live on the public/.test(hub) &&
    !/Bug and idea reports go to/.test(hub));
yes('hub Gallery loads one staff grid of pending + live',
    /function loadGalleryStaff\(after\)/.test(hub) &&
    /\/api\/gallery\/pending/.test(hub) &&
    /\/api\/public/.test(hub) &&
    /send\('\/api\/gallery\/approved', \{ name: name \}, 'DELETE'\)/.test(hub));
yes('hub live pictures are a grid of cards with Delete',
    /'<div class="shots">' \+ live\.map\(galLive\)/.test(hub) &&
    /function galLive\(g\)[\s\S]{0,700}data-galdel/.test(hub) && /\.shots\{/.test(hub));
yes('hub pending cards show Accept and Delete, no Reject',
    /data-galok/.test(hub) && />Accept</.test(hub) &&
    /data-galdel/.test(hub) && !/data-galno/.test(hub) &&
    /\/api\/gallery\/approve/.test(hub) &&
    !/\/api\/gallery\/reject/.test(hub) && !/>Reject</.test(hub));
yes('Accept and Delete refresh the one staff grid',
    (hub.match(/loadGalleryStaff\(after\); \}/g) || []).length >= 3 && !/loadGalleryQueue\(\)/.test(hub));

yes('new gallery copy has no em dash', !/[\u2014\u2013]/.test(
  (home.match(/Send a picture[\s\S]{0,400}/) || [''])[0] +
  (home.match(/gal-show[\s\S]{0,200}/) || [''])[0] +
  (hub.match(/function drawUploads\(\)[\s\S]*?\n\/\* -+ inbox/) || ['\u2014'])[0]
));

console.log('');
console.log(pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
