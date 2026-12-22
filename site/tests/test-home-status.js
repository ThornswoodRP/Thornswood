// test-home-status.js
//
// The chips under the painting on the home page say what they mean.
//
// WHY. Issue #884. With the server up and nobody on, the line beside the
// green dot read 'The world is open', and Djinn read it on 28 September as
// the game being open to the public. It is alpha and application based
// everywhere else on the site; the dot only says the server is up. Patrick:
// "The green light shows the server is up also". Since #9206 the dot's chip
// names the server and its state, the count is a chip of its own (his answer
// on 19 Dec: show it), and the band under them says how to get in, by the one
// switch.
//
// This lifts paintStatus and statusUnknown out of home.js and runs them with
// a stand-in document, and reads the band out of home.html.
//
// Read only.
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const PUB = path.join(__dirname, '..', '..', 'site', 'public');
const read = (f) => fs.readFileSync(path.join(PUB, f), 'utf8').split(String.fromCharCode(13)).join('');
const src = read('home.js'), html = read('home.html');

let pass = 0, fail = 0;
function yes(what, cond) {
  if (cond) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what); }
}

// paintStatus in home.js, which the first load, each ask after it and a page
// brought back from the back and forward cache all call (#3218).
const lift = (name) => (new RegExp('\\nfunction ' + name + '\\([a-z]*\\) \\{\\n[\\s\\S]*?\\n\\}\\n').exec(src) || [''])[0];
const code = lift('paintStatus') + lift('statusUnknown');
yes('home.js has its status chips', /function paintStatus/.test(code) && /function statusUnknown/.test(code));

const els = {};
['dot', 'livetext', 'figOnline', 'figOnlineWrap', 'figFull'].forEach((id) => { els[id] = { textContent: '', className: '', hidden: true }; });
const box = { document: { getElementById: (id) => els[id] || null }, String: String };
vm.runInNewContext(code + '\nthis.paint = paintStatus; this.unknown = statusUnknown;', box);
// What somebody reads: the server's chip, then each chip that shows.
function read1() {
  return [els.livetext.textContent, els.figOnlineWrap.hidden ? '' : els.figOnline.textContent + ' in the world now',
    els.figFull.hidden ? '' : els.figFull.textContent].filter(Boolean).join(' | ');
}
function run(status) { box.paint({ status: status }); return read1(); }
const all = [];
function says(what, got, want) { all.push(got); yes(what + ": '" + want + "' (got '" + got + "')", got === want); }

says('nobody on', run({ up: true, online: 0 }), 'Main online | 0 in the world now');
yes('  with the dot lit', els.dot.className === 'dot on');
yes('  and nothing that reads as open to everybody', !/open/i.test(read1()));
says('one on', run({ up: true, online: 1 }), 'Main online | 1 in the world now');
says('three on', run({ up: true, online: 3, max: 25 }), 'Main online | 3 in the world now');
says('full', run({ up: true, online: 25, max: 25 }), 'Main online | 25 in the world now | Full');
// Out of the server's own number when it says one (#481): 25 of 30 is full
// for people, the rest are staff seats.
says('full for people at 25 of 30, one waiting', run({ up: true, online: 25, max: 30, line: 1, full: true }), 'Main online | 25 in the world now | Full, 1 waiting');
// Painted again over a page that showed people on, as Back to the page does
// (#3218): the dot goes out and the count goes with it.
says('down after that', run({ up: false }), 'Main offline');
yes('  with the dot out', els.dot.className === 'dot');
run({ up: true, online: 3 });
box.unknown();
says('no answer from the site after three on', read1(), 'Main: no answer');
yes('  with the dot out', els.dot.className === 'dot');

const chip = html.slice(html.indexOf('id="live"'), html.indexOf('</div>', html.indexOf('id="live"')));
yes('the count\'s chip says in the world now', /id="figOnlineWrap" hidden><b id="figOnline">0<\/b> in the world now</.test(chip));
yes('the band says it is an alpha and that getting in is an application, with the way to apply',
    /<!-- alpha -->\s*<span class="grow">Alpha, [^<]*apply in the Discord\.<\/span>\s*<a href="DISCORD_URL"[^>]*>Apply/.test(html));

const said = all.join(' ');
yes('no em dash in what it says', said.indexOf(String.fromCharCode(0x2014)) < 0);
yes('never the word the house rules forbid', !new RegExp('pla' + 'yer', 'i').test(said));

console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
