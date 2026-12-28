// The browser and server use the same screenshot parser and renderer.
const assert = require('assert');
const fs = require('fs');
const vm = require('vm');
const path = require('path');
const cases = require('./fixtures/news-picture-cases.json');
const file = path.join(__dirname, '../site/public/news-pictures.js');
const pictures = require(file);
for (const c of cases) assert.deepStrictEqual(pictures.parse(c.line), c.image, c.line);
const browser = { window: {} }; vm.createContext(browser); vm.runInContext(fs.readFileSync(file, 'utf8'), browser);
assert.equal(browser.window.ThornswoodNewsPictures.html(cases[0].image), pictures.html(cases[0].image));
const html = pictures.html(cases[1].image);
assert(html.includes('&lt;tags&gt;') && html.includes('&quot;quotes&quot;'));
assert(!html.includes('style=') && html.includes('loading="lazy"'));
// The hub has no news of its own: its News link goes to /news.
for (const name of ['home.css']) {
  const css = fs.readFileSync(path.join(__dirname, '../site/public', name), 'utf8');
  assert(css.includes('.news-picture-image{display:block;width:100%;height:auto}') && css.includes('.news-picture figcaption{overflow-wrap:anywhere;'));
}
assert.equal(pictures.html({url:'javascript:alert(1)',alt:'bad'}), '');
assert.equal(pictures.html(null), '');
const two = [cases[0].image, { url: 'javascript:alert(1)', alt: 'bad' }, cases[1].image];
assert.equal(pictures.list(two), '<div class="news-pictures">' + pictures.html(cases[0].image) + pictures.html(cases[1].image) + '</div>');
assert.equal(pictures.list([]) + pictures.list(undefined), '');
assert.equal(pictures.lines({ details: 'One <line>' }), '<ul><li>One &lt;line&gt;</li></ul>');
assert.equal(pictures.lines({}), '');
assert.equal(pictures.lines({ details: ['a', 'b'], groups: [{ area: 'Magic & more', details: ['a'] }, { area: 'Trade', details: ['b'] }] }),
  '<h3>Magic &amp; more</h3><ul><li>a</li></ul><h3>Trade</h3><ul><li>b</li></ul>');
console.log('PASS News screenshot contract, shared browser/server rendering, escaping and safe URLs');

async function integration() {
  const fixture = { launcher: '1.3.99', news: [{ title: 'A clearer character panel', details: ['Keep this text', 'And this'], groups: [{ area: 'Menus', details: ['Keep this text'] }, { area: 'Trade', details: ['And this'] }], images: [cases[1].image, cases[0].image] }] };
  const siteFiles = require('./site-files'), os = require('os'), crypto = require('crypto');
  const home = siteFiles.page('home.js');
  const branch = home.slice(home.indexOf("} else if (here === '/news') {") + "} else if (here === '/news') {".length, home.indexOf("} else if (here === '/gallery') {"));
  const drawNews = home.slice(home.indexOf('function drawNews(d) {'), home.indexOf('\n}\n', home.indexOf('function drawNews(d) {')) + 3);
  const escape = s => String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  for (const helper of [pictures, null]) {
    let output = '';
    const context = { window: { ThornswoodNewsPictures: helper }, request: () => Promise.resolve({json: () => Promise.resolve(fixture)}),
      show: html => { output = html; }, esc: escape, newsDay: String, keepUp() {} };
    vm.createContext(context); vm.runInContext(drawNews + branch, context);
    await new Promise(resolve => setImmediate(resolve));
    assert(output.includes('Keep this text') && !output.includes('Could not load'));
    assert.equal(output.includes('<h3>Menus</h3><ul><li>Keep this text</li></ul><h3>Trade</h3>'), !!helper, 'the lines stand under their headings');
    assert.equal(output.includes('news-picture'), !!helper, 'public client renderer tolerates a missing helper');
    assert(output.includes('&lt;tags&gt;'), 'public client preserves the caption even without its image helper');
  }
  const {spawn} = require('child_process');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ts-news-pictures-'));
  let child;
  try {
    siteFiles.copy(dir);
    for (const file of ['home.html','home.js','index.html','hub.js']) fs.copyFileSync(path.join(siteFiles.APP, 'public', file), path.join(dir, 'public', file));
    fs.mkdirSync(path.join(dir, 'data'), {recursive:true});
    fs.writeFileSync(path.join(dir, 'data/news.json'), JSON.stringify(fixture));
    fs.writeFileSync(path.join(dir, 'config.json'), JSON.stringify({password:crypto.randomBytes(24).toString('hex'), secret:crypto.randomBytes(32).toString('hex'), passKey:crypto.randomBytes(32).toString('hex')}));
    child = spawn(process.execPath, ['server.js'], {cwd:dir, windowsHide:true, env:{...process.env,
      THORNSWOOD_DOCS_PORT:'0', THORNSWOOD_DOCS_LOCAL:'1', THORNSWOOD_GITHUB_API:'http://127.0.0.1:1', THORNSWOOD_CHAT_DIR:path.join(dir,'chat')}});
    const running = await siteFiles.listening(child);
    const base = 'http://127.0.0.1:' + running.port;
    const api = await (await fetch(base + '/api/releases')).json();
    assert.deepStrictEqual(api.news[0].images, fixture.news[0].images, 'normal public API retains the screenshots');
    assert.deepStrictEqual(api.news[0].groups, fixture.news[0].groups, 'and the headings');
    const page = await (await fetch(base + '/news')).text();
    assert(page.includes('<h3>Menus</h3><ul><li>Keep this text</li></ul><h3>Trade</h3><ul><li>And this</li></ul>'), 'SSR shows the headings');
    assert(page.split('<figure class="news-picture">').length === 3 && page.includes('&lt;tags&gt;'), 'SSR shows both escaped images and captions');
    assert(page.includes('/news-pictures.js'), 'public shell loads the helper');
    const asset = await fetch(base + '/news-pictures.js');
    assert.equal(asset.status, 200); assert((await asset.text()).includes('ThornswoodNewsPictures'));
    console.log('PASS News screenshots through HTTP API, SSR and the public client');
    console.log('2 passed, 0 failed');
  } finally {
    if (child && child.exitCode === null) { child.kill(); await new Promise(resolve => child.once('exit', resolve)); }
    fs.rmSync(dir, {recursive:true,force:true});
  }
}
integration().catch(error => { console.error(error); process.exitCode = 1; });
