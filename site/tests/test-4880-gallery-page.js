'use strict';
/*
  test-4880-gallery-page.js

      node site/tests/test-4880-gallery-page.js

  Issue #4880. Three rules in the public pages (site/lib/public.js) that no
  site test held:
    A  the /gallery page shows at most 24 approved pictures, the newest, in
       the order its own "Newest first" and /api/public list them (#10635);
    B  it shows only a picture whose address is a /shot/ address, so a row in
       gallery.json pointing anywhere else is left out;
    C  every page's JSON-LD block has its "<" written as \u003c, so the
       page's metadata can never end the script early.

  One copy of the site in a scratch folder on a spare port. gallery.json holds
  26 rows: 25 pictures at /shot/ and, sixth, one at another address. A picture
  is added to the end of gallery.json when it is approved, so the newest 24
  are the last 24 rows: with the cap taken first and the odd row inside it,
  the page shows 23 pictures, the newest first, and never the two oldest. For C the copy's own Credits description is
  given a closing script tag, as page metadata someday written by staff
  could be, and the Credits page's JSON-LD must still read back whole.

  Nothing leaves the machine, and the scratch folder is removed at the end.
*/
const fs = require('fs'), path = require('path'), os = require('os');
const http = require('http'), { spawn } = require('child_process');
const siteFiles = require('../../tests/site-files');

const app = path.join(__dirname, '..', '..', 'site');
const work = fs.mkdtempSync(path.join(os.tmpdir(), 'tw-4880-'));
const CREDITS = 'Everyone whose work Thornswood is built on.';
const PLANTED = CREDITS + ' </script><script>window.planted4880=1</script>';
let server, pass = 0, fail = 0;

function yes(what, cond) {
  if (cond) { pass++; console.log('PASS  ' + what); } else { fail++; console.log('FAIL  ' + what); }
}
function ask(port, route) {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port, path: route, headers: { accept: 'text/html' }, agent: false }, (res) => {
      let body = ''; res.setEncoding('utf8');
      res.on('data', (b) => { body += b; });
      res.on('end', () => resolve({ status: res.statusCode, body }));
    });
    req.on('error', reject);
    req.setTimeout(5000, () => req.destroy(new Error('HTTP timeout')));
    req.end();
  });
}

async function main() {
  let planted = false;
  siteFiles.copy(work, path.join(app, 'server.js'), (text, rel) => {
    if (!/(^|\/)pages\.js$/.test(rel.split('\\').join('/')) || text.indexOf("'" + CREDITS + "'") < 0) return text;
    planted = true;
    return text.split("'" + CREDITS + "'").join(JSON.stringify(PLANTED));
  });
  yes('the copy\'s Credits description carries a closing script tag', planted);
  fs.cpSync(path.join(app, 'public'), path.join(work, 'public'), { recursive: true });
  fs.cpSync(path.join(app, 'data'), path.join(work, 'data'), { recursive: true });
  const cfg = JSON.parse(fs.readFileSync(path.join(app, 'config.example.json'), 'utf8'));
  cfg.secret = 'disposable-site-test-secret'; cfg.password = 'disposable-test-password';
  fs.writeFileSync(path.join(work, 'config.json'), JSON.stringify(cfg));
  const rows = Array.from({ length: 25 }, (_, i) => ({ name: 'shot-' + i + '.png', url: '/shot/shot-' + i + '.png', by: 'Test author' }));
  rows.splice(5, 0, { name: 'elsewhere.png', url: 'https://elsewhere.example/elsewhere.png', by: 'Test author' });
  fs.writeFileSync(path.join(work, 'data', 'gallery.json'), JSON.stringify(rows));

  server = spawn(process.execPath, [path.join(work, 'server.js')], { cwd: work, stdio: 'pipe',
    env: { ...process.env, THORNSWOOD_DOCS_LOCAL: '1', THORNSWOOD_DOCS_PORT: '0', THORNSWOOD_GITHUB_API: 'http://127.0.0.1:1' } });
  const port = (await siteFiles.listening(server)).port;

  const gallery = await ask(port, '/gallery');
  yes('/gallery is served (' + gallery.status + ')', gallery.status === 200);
  const cards = gallery.body.match(/<figure class="shot">/g) || [];
  yes('A and B: the newest 24 rows less the odd one show, 23 pictures (' + cards.length + ')', cards.length === 23);
  yes('A: the two oldest /shot/ rows are past the cap and do not show', gallery.body.indexOf('/shot/shot-2.png') >= 0 &&
      gallery.body.indexOf('/shot/shot-1.png') < 0 && gallery.body.indexOf('/shot/shot-0.png') < 0);
  const shown = (gallery.body.match(/\/shot\/shot-\d+\.png/g) || []).filter((u, i, all) => all.indexOf(u) === i);
  const api = JSON.parse((await ask(port, '/api/public?galleryLimit=24')).body).gallery
    .map((g) => g.url).filter((u) => /^\/shot\//.test(u));
  yes('A: the page lists the pictures in the order /api/public sends them, the newest first (#10635): ' + shown.slice(0, 3).join(' '),
      shown[0] === '/shot/shot-24.png' && JSON.stringify(shown) === JSON.stringify(api));
  yes('B: the row at another address is left out', gallery.body.indexOf('elsewhere.example') < 0);

  const credits = await ask(port, '/credits');
  yes('/credits is served (' + credits.status + ')', credits.status === 200);
  const ld = (credits.body.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/) || [])[1] || '';
  yes('C: the JSON-LD block holds no raw "<"', ld !== '' && ld.indexOf('<') < 0);
  let graph = [];
  try { graph = JSON.parse(ld)['@graph']; } catch (e) { graph = []; }
  yes('C: the JSON-LD reads back whole, with the description as written',
      graph.some((n) => n['@type'] === 'WebPage' && n.description === PLANTED));
  yes('C: the planted script never reaches the page as a script',
      credits.body.indexOf('<script>window.planted4880=1</script>') < 0);
}

main().catch((e) => { fail++; console.log('FAIL  the harness itself threw: ' + String(e && e.stack ? e.stack : e).replace(/\n/g, '\n      ')); }).finally(async () => {
  if (server && server.exitCode === null) { const exited = new Promise((r) => server.once('exit', r)); server.kill(); await exited; }
  fs.rmSync(work, { recursive: true, force: true });
  console.log('');
  console.log(pass + ' passed, ' + fail + ' failed');
  process.exitCode = fail ? 1 : 0;
});
