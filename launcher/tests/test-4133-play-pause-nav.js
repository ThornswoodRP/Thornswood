// test-4133-play-pause-nav.js
//
//     node launcher/tests/test-4133-play-pause-nav.js
//
// Issue #4133. Two things on the Play page moved by themselves with no way
// to stop them, which WCAG 2.2.2 (Pause, Stop, Hide) asks for of anything
// that moves for more than five seconds: the "From the world" spotlight,
// which turns every seven seconds (galleryTimer), and the moving strip in
// the title band, which loops (StartHeaderVideo). And the left rail marked
// the open page only by how it looked (Tag "on" in the Nav theme), so UI
// Automation saw five buttons alike and a screen reader could not say which
// page was open (WCAG 4.1.2).
//
//   1. GalleryDecide, lifted from Shell.cs with GalleryHeld from
//      ShellPlayPause.cs and run on stand-ins: the spotlight turns on the
//      Play page, and stops while it is paused, while the pointer is on it
//      and while keyboard focus is inside it, and turns again after each.
//      (The strip's pause is run the same way in test-header-video.js.)
//   2. Both Pause buttons are in the window where they belong, are buttons a
//      keyboard reaches, have names a screen reader reads, and are wired to
//      the flags 1 reads; the hold follows the pointer and the focus.
//   3. The five page items on the rail are NavButtons, whose automation
//      peer has the SelectionItem pattern, selected when the item's Tag is
//      "on", which ShowPage sets for the open page, and says so to Windows
//      when it changes. Help, which opens the site, stays a plain button.
//
// Reads the launcher's source, writes nothing, starts nothing.
'use strict';
const fs = require('fs');
const path = require('path');

const APP = path.join(__dirname, '..', 'app');
const CR = String.fromCharCode(13);
let pass = 0, fail = 0;
function yes(what, cond, why) {
  if (cond) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what + (why ? '\n      ' + why : '')); }
}
function read(name) {
  const p = path.join(APP, name);
  return fs.existsSync(p) ? fs.readFileSync(p, 'utf8').split(CR).join('') : '';
}
function braces(src, from) {
  const open = src.indexOf('{', from);
  if (open < 0) return null;
  let depth = 0;
  for (let i = open; i < src.length; i++) {
    if (src[i] === '{') depth++;
    else if (src[i] === '}' && --depth === 0) return { open, close: i, inner: src.slice(open + 1, i) };
  }
  return null;
}
function method(src, signature) {
  const at = src.indexOf(signature);
  if (at < 0) return '';
  const b = braces(src, at);
  return b ? src.slice(at, b.close + 1) : '';
}
function done() {
  console.log('');
  console.log(pass + ' passed, ' + fail + ' failed');
  process.exitCode = fail ? 1 : 0;
}

const SHELL = read('Shell.cs');
const PAUSE = read('ShellPlayPause.cs');
const NAV = read('NavButton.cs');
const XAML = read('MainWindow.axaml');

// ---- 1. the spotlight's decide, lifted and run --------------------------------
const decide = method(SHELL, 'static void GalleryDecide()');
yes('1. GalleryDecide is in Shell.cs', decide.length > 0);
const held = method(PAUSE, 'static bool GalleryHeld()');
yes('1. GalleryHeld, the hold on the spotlight, is in ShellPlayPause.cs', held.length > 0);
let decideFn = null, heldFn = null;
if (decide && held) {
  const toJs = (s) => s.replace(/\bbool\s+(\w+)\s*=/g, 'var $1 =');
  try {
    heldFn = new Function('env', 'with (env) {' + toJs(braces(held, 0).inner) + '\n}');
    decideFn = new Function('env', 'with (env) {' + toJs(braces(decide, 0).inner) + '\n}');
  } catch (e) { console.log('      ' + e.message); }
}
yes('1. both read as functions the stand-ins can run', !!decideFn && !!heldFn);
if (!decideFn || !heldFn) { done(); return; }

function world() {
  const timer = { IsEnabled: false };
  timer.Start = function () { timer.IsEnabled = true; };
  timer.Stop = function () { timer.IsEnabled = false; };
  const env = {
    galleryTimer: timer,
    galleryShots: [],
    galleryPaused: false,
    galleryCard: { IsPointerOver: false, IsKeyboardFocusWithin: false },
    playing: false,
    PagePlay: 0,
    pages: [{ IsVisible: true }],
    win: { IsVisible: true, WindowState: 'Normal' },
    WindowState: { Minimized: 'Minimized', Normal: 'Normal', Maximized: 'Maximized' }
  };
  env.GalleryHeld = function () { return heldFn(env); };
  env.decide = function () { decideFn(env); };
  return env;
}
let threw = null;
try {
  const w = world();
  w.decide();
  yes('1. on the Play page, the spotlight turns', w.galleryTimer.IsEnabled);
  w.galleryPaused = true; w.decide();
  yes('1. paused by its button: it stops', !w.galleryTimer.IsEnabled);
  w.pages[0].IsVisible = false; w.decide(); w.pages[0].IsVisible = true; w.decide();
  yes('1.   and another page and back does not start it while it is paused', !w.galleryTimer.IsEnabled);
  w.galleryPaused = false; w.decide();
  yes('1.   Play on the same button: it turns again', w.galleryTimer.IsEnabled);
  w.galleryCard.IsPointerOver = true; w.decide();
  yes('1. the pointer on the spotlight holds it', !w.galleryTimer.IsEnabled);
  w.galleryCard.IsPointerOver = false; w.decide();
  yes('1.   and it turns again once the pointer leaves', w.galleryTimer.IsEnabled);
  w.galleryCard.IsKeyboardFocusWithin = true; w.decide();
  yes('1. keyboard focus inside the spotlight (its Pause button) holds it', !w.galleryTimer.IsEnabled);
  w.galleryCard.IsKeyboardFocusWithin = false; w.decide();
  yes('1.   and it turns again once focus moves on', w.galleryTimer.IsEnabled);
  w.playing = true; w.decide();
  yes('1. a game running still stops it, as before', !w.galleryTimer.IsEnabled);
  w.playing = false; w.win.WindowState = 'Minimized'; w.decide();
  yes('1. minimised still stops it, as before', !w.galleryTimer.IsEnabled);
} catch (e) { threw = e; }
yes('1. the lifted code ran without an error', threw === null, threw && threw.message);

// ---- 2. the Pause buttons -----------------------------------------------------
function element(name) {
  const at = XAML.indexOf('x:Name="' + name + '"');
  if (at < 0) return '';
  const start = XAML.lastIndexOf('<', at);
  return XAML.slice(start, XAML.indexOf('>', at) + 1);
}
function within(outerName, innerName) {
  const at = XAML.indexOf('x:Name="' + outerName + '"');
  const start = XAML.lastIndexOf('<', at);
  const tag = XAML.slice(start + 1).match(/^[\w:]+/)[0];
  const end = XAML.indexOf('</' + tag + '>', at);
  const inner = XAML.indexOf('x:Name="' + innerName + '"');
  return at >= 0 && inner > at && inner < end;
}
for (const [name, card, what] of [['BtnGalleryPause', 'GalleryCard', 'the spotlight'], ['BtnHeaderVideoPause', null, 'the moving strip']]) {
  const el = element(name);
  yes('2. ' + what + ' has a Pause button, ' + name, /^<Button\b/.test(el));
  yes('2.   which a keyboard reaches (not taken out of the tab order or focus)', !!el && !/IsTabStop="False"|Focusable="False"|IsHitTestVisible="False"/.test(el));
  yes('2.   and which a screen reader names', /AutomationProperties\.Name="Pause the [a-z ]+"/.test(el));
  if (card) yes('2.   inside the spotlight, so pressing it is on the card it pauses', within(card, name));
}
yes('2. the strip\'s button sits on the band, not inside the art that takes no clicks',
  XAML.indexOf('x:Name="BtnHeaderVideoPause"') > XAML.indexOf('x:Name="StatRow"') && !within('HeaderArt', 'BtnHeaderVideoPause'));
yes('2. the whole spotlight counts as under the pointer (a background)', /x:Name="GalleryCard"[^>]*Background="Transparent"/.test(XAML));

const wire = method(PAUSE, 'static void WirePlayPauses()');
yes('2. WirePlayPauses is wired at the start, after StartGallery', /StartGallery\(\);\s*WirePlayPauses\(\);/.test(SHELL));
yes('2. the spotlight\'s button flips galleryPaused, says so, and decides again',
  /galleryPaused = !galleryPaused;\s*SayPause\(galleryPause, galleryPaused, "pictures"\);\s*GalleryDecide\(\);/.test(wire));
yes('2. the strip\'s button flips videoPaused, says so, and decides again',
  /videoPaused = !videoPaused;\s*SayPause\(videoPause, videoPaused, "moving picture"\);\s*headerVideoDecide\(\);/.test(wire));
yes('2. the strip reads videoPaused where it decides whether it plays',
  /bool seen = win\.IsVisible && page\.IsVisible && win\.WindowState != WindowState\.Minimized && !playing && !videoPaused && shotUp == null;/.test(method(SHELL, 'static void StartHeaderVideo()')));
yes('2. the hold follows the pointer and the keyboard focus on the card',
  /e\.Property == InputElement\.IsPointerOverProperty \|\| e\.Property == InputElement\.IsKeyboardFocusWithinProperty\)\s*GalleryDecide\(\);/.test(wire));
yes('2. paused, the button reads Play and its name says so',
  /b\.Content = paused \? "Play" : "Pause";/.test(PAUSE) && /AutomationProperties\.SetName\(b, \(paused \? "Play the " : "Pause the "\) \+ what\);/.test(PAUSE));
yes('2. the strip\'s button shows only while the strip does',
  /videoPause\.IsVisible = layer\.IsVisible;/.test(wire) && /if \(e\.Property == Visual\.IsVisibleProperty\) videoPause\.IsVisible = layer\.IsVisible;/.test(wire));

// ---- 3. the rail says which page is open --------------------------------------
for (const n of ['NavPlay', 'NavGallery', 'NavNews', 'NavDiag', 'NavSettings']) {
  yes('3. ' + n + ' is a NavButton', /^<tw:NavButton\b/.test(element(n)));
}
yes('3. Help, which opens the site and is no page, stays a plain button', /^<Button\b/.test(element('NavHelp')));
yes('3. the window knows the launcher\'s own controls (xmlns:tw)', /xmlns:tw="using:Thornswood"/.test(XAML));
yes('3. NavButton is a Button that makes a NavPeer',
  /public sealed class NavButton : Button/.test(NAV) && /OnCreateAutomationPeer\(\) \{ return new NavPeer\(this\); \}/.test(NAV));
yes('3. NavPeer has the SelectionItem pattern, as a tab item',
  /class NavPeer : ButtonAutomationPeer, ISelectionItemProvider/.test(NAV) && /AutomationControlType\.TabItem/.test(NAV));
yes('3. it is selected when the item\'s Tag is "on"',
  /public bool IsSelected \{ get \{ return \(\(NavButton\)Owner\)\.IsOpen; \} \}/.test(NAV) &&
  /public bool IsOpen \{ get \{ return string\.Equals\(Tag as string, "on", StringComparison\.Ordinal\); \} \}/.test(NAV));
yes('3. and ShowPage sets Tag "on" on the open page\'s item and "off" on the rest',
  /navButtons\[k\]\.Tag = \(k == i\) \? "on" : "off";/.test(method(SHELL, 'static void ShowPage(int i)')));
yes('3. a change of Tag is said to Windows as IsSelected',
  /change\.Property != TagProperty/.test(NAV) && /RaisePropertyChangedEvent\(SelectionItemPatternIdentifiers\.IsSelectedProperty, was, now\);/.test(NAV));

done();
