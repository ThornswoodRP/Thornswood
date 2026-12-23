'use strict';
// Whole current hub page on the shared browser-order DOM. Real Linked accounts
// handlers produce repeated results; controlled frames check publication order.
// DOM/AX changes are evidence of exposure, not proof a screen reader spoke.
const assert = require('node:assert/strict');
const hubPage = require('../../tests/fixtures/hub-page');
let pass = 0, fail = 0;
function test(name, fn) { try { fn(); pass++; console.log('PASS ' + name); } catch (e) { fail++; console.log('FAIL ' + name + ': ' + e.message); } }
const ID = '333333333333333333';
async function page() {
  const linked = [{ id: ID, name: 'Bjorn', profiles: [2002] }];
  const h = await hubPage({ path: '/linked', data: { linked }, answer: (url) => (url === '/api/staff/note' ? { status: 200, body: { ok: true } } : undefined) }).ready();
  h.region = () => h.id('hubsaid');
  h.note = async () => {
    h.press('button[data-act="note"]');
    h.type('#boxtext', 'a test note');
    h.press('#boxgo');
    await h.tick();
  };
  return h;
}
(async () => {
  const p = await page(), region = p.region();
  test('the real shell mounts one polite status region outside the redraw area', () => {
    assert.equal(region.getAttribute('role'), 'status');
    assert.equal(region.getAttribute('aria-live'), 'polite');
    assert.equal(p.doc.getElementById('page').contains(region), false);
  });
  await p.note();
  test('the actual note handler sends one note request and leaves focus on its replacement button', () => {
    assert.equal(p.sent('/api/staff/note').length, 1);
    assert.equal(p.focused().getAttribute('data-act'), 'note');
  });
  test('a committed note leaves the status empty before the first render turn', () => assert.equal(region.textContent, ''));
  p.frame();
  test('the cleared status survives a whole render turn before text returns', () => assert.equal(region.textContent, ''));
  p.frame();
  test('the next render publishes the actual note result in the same mounted region', () => {
    assert.equal(p.region(), region); assert.equal(region.textContent, 'Note added for Bjorn.');
  });
  await p.note();
  test('an identical second real result clears the previously published message', () => assert.equal(region.textContent, ''));
  p.frame();
  test('the identical result has an observable empty render between publications', () => assert.equal(region.textContent, ''));
  p.frame();
  test('the identical result is published again without repeating the server action', () => {
    assert.equal(region.textContent, 'Note added for Bjorn.');
    assert.equal(p.sent('/api/staff/note').length, 2);
  });
  const q = await page();
  q.win.announce('Older result'); q.frame();
  const stale = Array.from(q.frames.values());
  q.win.announce('Newest result');
  test('a superseded frame cannot publish an older result even if cancellation raced', () => {
    stale.forEach(fn => fn()); assert.equal(q.region().textContent, '');
  });
  q.frame(); q.frame();
  test('only the latest result reaches the live region', () => assert.equal(q.region().textContent, 'Newest result'));
  q.win.announce('Must be canceled'); q.frame(); const cleared = Array.from(q.frames.values()); q.win.announce('');
  q.frame(); q.frame(); cleared.forEach(fn => fn());
  test('explicit clear cancels pending text and rejects a raced callback', () => assert.equal(q.region().textContent, ''));
  q.win.announce('Replaced result'); q.frame(); const replaced = q.region();
  replaced.parentNode.innerHTML = '<p id="hubsaid" role="status" aria-live="polite"></p>';
  q.frame();
  test('a replacement region cannot receive the prior region owner\'s pending text', () => {
    assert.equal(replaced.textContent, ''); assert.equal(q.region().textContent, '');
  });
  q.win.announce('Detached result'); q.frame(); const old = q.region();
  old.parentNode.innerHTML = ''; q.frame();
  test('a disconnected status node cannot receive a delayed result', () => assert.equal(old.textContent, ''));
  q.win.announce('No region');
  test('a missing region schedules no publication', () => assert.equal(q.frames.size, 0));
  console.log('\n' + pass + ' passed, ' + fail + ' failed'); process.exitCode = fail ? 1 : 0;
})().catch(e => { console.error(e.stack); process.exitCode = 1; });
