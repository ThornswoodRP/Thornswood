// Full-picture Play backdrop, shared still/video framing and native timing.
const REPO_DIR = require('path').join(__dirname, '..', '..'); // this harness is in launcher\tests\, the repository is two folders up
const fs = require('fs');
const path = require('path');

const CR = String.fromCharCode(13);
function read(rel) { return fs.readFileSync(path.join(REPO_DIR, rel), 'utf8').split(CR).join(''); }
const ART = read(path.join('launcher', 'app', 'Art.cs'));
const SHELL = read(path.join('launcher', 'app', 'Shell.cs'));
const XAML = read(path.join('launcher', 'app', 'MainWindow.axaml'));

let pass = 0, fail = 0, skip = 0;
function yes(what, cond) {
  if (cond) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what); }
}
function note(what) { skip++; console.log('SKIP  ' + what); }
function done() {
  console.log('');
  console.log(pass + ' passed, ' + fail + ' failed' + (skip ? ', ' + skip + ' skipped' : ''));
  process.exitCode = fail ? 1 : 0;
}

/* From the opening brace at or after `from` to its matching closing brace. */
function braces(src, from) {
  const open = src.indexOf('{', from);
  if (open < 0) return null;
  let depth = 0;
  for (let i = open; i < src.length; i++) {
    if (src[i] === '{') depth++;
    else if (src[i] === '}') { depth--; if (depth === 0) return { open: open, close: i, inner: src.slice(open + 1, i) }; }
  }
  return null;
}
function method(src, signature) {
  const at = src.indexOf(signature);
  if (at < 0) return '';
  const b = braces(src, at);
  return b ? src.slice(at, b.close + 1) : '';
}
/* The element or comment-free slice of XAML between two markers. */
function between(src, from, to) {
  const a = src.indexOf(from);
  if (a < 0) return '';
  const b = to ? src.indexOf(to, a) : src.length;
  return b < 0 ? src.slice(a) : src.slice(a, b);
}
// Comments out the way the site takes them out (#5641).
const { noComments } = require('../../tests/html-comments');
function uncommented(xaml) { return noComments(xaml); }
/* C# with its comments taken out, for a check about what the code does rather
   than what a comment says about it. */
function code(cs) {
  return cs.replace(/\/\*[\s\S]*?\*\//g, '').split('\n')
           .filter(function (l) { return l.trim().indexOf('//') !== 0; })
           .map(function (l) { return l.replace(/\/\/.*$/, ''); }).join('\n');
}

// ---- bar 1: the band, the stretch, the alignment and one shared crop ----------
yes('backdrop fills behind the content without intercepting input', /<Grid x:Name="Backdrop" IsHitTestVisible="False">/.test(XAML) && XAML.indexOf('x:Name="Backdrop"') < XAML.indexOf('x:Name="LookBody"'));

const header = method(ART, 'public static ImageBrush Header()');
yes('Art.Header is in Art.cs', header.length > 0);
const band = method(ART, 'public static ImageBrush BandBrush(IImageBrushSource source)');
yes('Art.BandBrush, the one brush maker for the band, is in Art.cs', band.length > 0);
const video = method(SHELL, 'static void StartHeaderVideo()');
yes('StartHeaderVideo is in Shell.cs', video.length > 0);
if (!header || !band || !video) { done(); return; }

yes('the still is painted through BandBrush', /header = BandBrush\(bi\);/.test(header));
yes('and so is the video, each frame as it is put up', /layer\.Background = Art\.BandBrush\(shown\);/.test(video));
yes('the brush fills the band and crops what does not fit', /Stretch = Stretch\.UniformToFill;/.test(band));
yes('it never letterboxes the band (no Stretch.Uniform, no Stretch.Fill), and nothing else sets a stretch',
    !/Stretch = Stretch\.(Uniform|Fill);/.test(band) && !/Stretch\s*=/.test(header) && !/Stretch\s*=/.test(video));
yes('it is centred both ways', /AlignmentX = AlignmentX\.Center;/.test(band) && /AlignmentY = AlignmentY\.Center;/.test(band));

yes('the whole picture is used as the source', !/SourceRect\s*=/.test(header + band + video));

// ---- bar 2: a brush, never a control of its own ---------------------------------
yes('the video\'s frames go into one bitmap', /var shown = new WriteableBitmap\(/.test(video));
yes('painted onto the HeaderArtVideo border\'s background', /var layer = win\.HeaderArtVideo;/.test(video));
const artGrid = uncommented(between(XAML, '<Grid x:Name="HeaderArt"', '<!-- The rail\'s side'));
yes('only rotating gallery uses the two full-picture controls, video is a brush', (artGrid.match(/<tw:GalleryPicture\s/g) || []).length === 2 && !/<(MediaElement|MediaPlayerElement|VideoView)\b/.test(artGrid));
yes('no media control in video path', code(SHELL).indexOf('MediaElement') < 0 && code(ART).indexOf('MediaElement') < 0);
const atPicture = artGrid.indexOf('x:Name="HeaderArtPicture"');
const atVideo = artGrid.indexOf('x:Name="HeaderArtVideo"');
const atGallery = artGrid.indexOf('x:Name="GalleryImage"');
const atNext = artGrid.indexOf('x:Name="GalleryImageNext"');
yes('still, animated banner and rotating gallery are layered in order', atPicture > 0 && atPicture < atVideo && atVideo < atGallery && atGallery < atNext);
yes('readability veils are above the art', XAML.indexOf('<!-- The rail\'s side') > XAML.indexOf('x:Name="GalleryImageNext"') && XAML.indexOf('x:Name="BackdropDim"') < XAML.indexOf('x:Name="LookBody"'));

// ---- no Ken Burns ------------------------------------------------------------
yes('nothing scales or moves the band in the window file',
    !/HeaderArt[\s\S]{0,2000}?(ScaleTransform|RenderTransform|Storyboard|DoubleAnimation)/.test(uncommented(between(XAML, '<Grid x:Name="HeaderArt"', "<!-- The rail's side"))));
yes('nothing scales or moves it in the code either',
    !/(ScaleTransform|RenderTransform|DoubleAnimation|BeginAnimation|Transform\s*=)/.test(video) &&
    !/(ScaleTransform|RenderTransform|DoubleAnimation|Transform\s*=)/.test(header + band));
yes('the loop plays at its own speed, with no speed-up: each frame waits out its own time',
    !/SpeedRatio/.test(video) && /due \+= lasts;/.test(video) && /if \(left > TimeSpan\.Zero\) Thread\.Sleep\(left\);/.test(video) &&
    /lasts = frames\.Next\(\);/.test(video));
const next = method(ART, 'public TimeSpan Next()');
yes('and after the last frame comes the first, for ever, as it always was',
    /at = \(at \+ 1\) % frames\.Length;/.test(next));

const still = fs.readFileSync(path.join(REPO_DIR, 'launcher', 'launcher-banner.jpg'));
const original = fs.readFileSync(path.join(REPO_DIR, 'site', 'public', 'banner.jpg'));
yes('still is the approved full site picture, byte for byte', still.equals(original));
const animated = fs.readFileSync(path.join(REPO_DIR, 'launcher', 'launcher-banner.webp'));
yes('animated WebP is available and has the same 16:9 ratio', animated.toString('ascii', 8, 12) === 'WEBP' && animated.toString('ascii', 12, 16) === 'VP8X' && (animated[20] & 2) !== 0 && (animated.readUIntLE(24, 3) + 1) * 9 === (animated.readUIntLE(27, 3) + 1) * 16);
yes('both approved assets are loaded by the art code', header.includes('"launcher-banner.jpg"') && ART.includes('Bytes("launcher-banner.webp")'));
done();
