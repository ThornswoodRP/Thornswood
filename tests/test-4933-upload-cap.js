'use strict';
/*
  test-4933-upload-cap.js

      node tests/test-4933-upload-cap.js

  #4933. thornswood.net is proxied by Cloudflare, and on the zone's Free plan
  Cloudflare passes no request body over 100 MB: it answers its own 413 page.
  /api/upload took 200 MB, so a log between the two never reached the site.

    A  records/cloudflare-cache-rules.json still says the zone is on the free
       plan, which is where the 100 MB comes from;
    B  site/lib/uploads.js's UPLOAD_CAP and GALLERY_CAP are each no more than
       100 MB, and uploads.js exports UPLOAD_CAP;
    C  /api/upload in site/lib/serve.js passes UPLOAD_CAP to receiveUpload,
       and no upload door passes a number of its own;
    D  site/README.md gives the cap, says what Cloudflare does over it and how
       to send a bigger log, and no longer says 200 MB.

  If the zone's plan changes, A fails first and the cap can be moved with it.
  Read only.
*/
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8').replace(/\r\n/g, '\n');
const flat = (s) => s.replace(/\s+/g, ' ');

let pass = 0, fail = 0;
function yes(what, ok) {
  if (ok) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what); }
}

const ZONE = 100 * 1024 * 1024;

// A: the plan.
const rules = JSON.parse(read('records/cloudflare-cache-rules.json'));
yes('A  the zone is on Cloudflare\'s free plan, which passes 100 MB at most', /Cloudflare's free plan/.test(rules.what));

// B: the caps.
const up = read('site/lib/uploads.js');
const num = (name) => {
  const m = new RegExp('^const ' + name + ' = ([0-9 *]+);', 'm').exec(up);
  return m ? m[1].split('*').reduce((a, b) => a * Number(b.trim()), 1) : NaN;
};
yes('B  UPLOAD_CAP is no more than 100 MB (' + num('UPLOAD_CAP') + ')', num('UPLOAD_CAP') > 0 && num('UPLOAD_CAP') <= ZONE);
yes('B  GALLERY_CAP is no more than 100 MB (' + num('GALLERY_CAP') + ')', num('GALLERY_CAP') > 0 && num('GALLERY_CAP') <= ZONE);
yes('B  uploads.js exports UPLOAD_CAP', /Object\.assign\(module\.exports, \{[^}]*\bUPLOAD_CAP\b/.test(up));

// C: the doors.
const serve = read('site/lib/serve.js');
const at = serve.indexOf("if (p === '/api/upload' && req.method === 'POST')");
yes('C  serve.js has the /api/upload door', at >= 0);
yes('C  and it passes UPLOAD_CAP to receiveUpload', /receiveUpload\(req, res, asked, UPLOAD_CAP,/.test(serve.slice(at, at + 600)));
const calls = serve.match(/receiveUpload\(req, res, [^,]+, [^,]+,/g) || [];
yes('C  every receiveUpload call passes a named cap, ' + calls.length + ' of them',
  calls.length >= 3 && calls.every((c) => /, (UPLOAD_CAP|GALLERY_CAP|SMALL_CAP),$/.test(c)));

// D: the README.
const readme = flat(read('site/README.md'));
yes('D  the README gives the cap and its reason', /The cap is 100 MB, the most Cloudflare passes to the site on the zone's Free plan/.test(readme));
yes('D  and says what happens over it and how to send a bigger log',
  /Cloudflare answers its own 413 page and the site never sees the file, so a bigger log is sent zipped or in parts/.test(readme));
yes('D  and no longer says 200 MB', !/200 MB/.test(readme));

console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
