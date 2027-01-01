'use strict';
// #4566, #8872. Run the event source and owner script separately, as SkyMP
// does. No browser, game, socket, local save or server state.
const vm = require('vm');
const assert = require('node:assert/strict');
const gm = require('../../scripts/dev/gamemode-source');
const helpers = gm.buildParts(null, ['small-helpers.ts']).replace(/\r/g, '');
const helper = helpers.match(/function clientIdOfDesc\(\) \{[\s\S]*?\n\}/)[0];
const source = gm.buildParts(null, ['written-book-reader.ts']);
assert.ok(gm.order(gm.SOURCE).includes('written-book-reader.ts'));
const handler = () => { throw new Error('unexpected server call'); };
let sourceBody, property;
const standInEngine = require('../../tests/stand-in-engine');
const mp = standInEngine({
  makeEventSource(name, code) {
    assert.equal(name, '_twReadWrittenBook');
    sourceBody = code;
  },
  makeProperty(name, definition) {
    assert.equal(name, 'thornswoodWrittenBookRead');
    property = definition;
  }
});
mp._twReadWrittenBook = handler;
vm.runInNewContext(helper + '\n' + source, {mp});
assert.equal(mp._twReadWrittenBook, handler);
assert.equal(property.isSession, true);
assert.equal(property.isVisibleByOwner, true);
assert.equal(property.isVisibleByNeighbors, false);
assert.equal(property.updateNeighbor, '');
assert.ok(sourceBody && Buffer.byteLength(sourceBody) < 100 * 1024);
const install = new vm.Script(sourceBody);
const update = new vm.Script(property.updateOwner);
const base = 0xaa982008, title = 'Notes & letters';
const a = title + ' (book 100000000014)', b = title + ' (book 100000000015)';
const plain = title + '\n\n', shown = 'Notes &amp; letters\n\n';

function pack(...names) {
  return [{baseId: base, countDelta: names.length,
    extendDataList: names.map(name => [{type: 'TextDisplayData', name}])}];
}
function client(options = {}) {
  const listeners = new Set();
  const c = {now: 1000, actorId: 0xff000701, loaded: true, pack: pack(a, b), refused: [],
    requests: [], opens: [], logs: [], menus: new Set()};
  c.actor = {getFormID: () => 0x14, is3DLoaded: () => c.loaded};
  const sp = c.sp = Object.assign({
    storage: {ownerModel: {}},
    Game: {
      getModByName: file => file === 'Thornswood-Content.esp' ? 0xaa : 0xff,
      getPlayer: () => c.actor
    },
    Ui: {isMenuOpen: name => c.menus.has(name)},
    getExtraContainerChanges: id => id === 0x14 ? c.pack : [],
    on(event, fn) {
      const handle = {event, fn};
      listeners.add(handle);
      return handle;
    },
    unsubscribe: handle => listeners.delete(handle),
    setBookMenuRefused(id, refused) {
      c.refused.push([id, refused]);
      return id === base;
    },
    openBookWithText(id, text) { c.opens.push([id, text]); return true; },
    printConsole: line => c.logs.push(line)
  }, options);
  const clock = {now: () => c.now};
  const getMyFormIdInServerFormat = () => c.actorId;
  c.install = () => {
    if (c.ctx) c.ctx._expired = true;
    c.ctx = {sp, getMyFormIdInServerFormat, sendEvent: (requestId, name) => c.requests.push({requestId, name})};
    install.runInNewContext({ctx: c.ctx, Date: clock});
  };
  c.fire = (event, payload) => {
    for (const handle of listeners) if (handle.event === event) handle.fn(payload);
  };
  c.read = (name, bookId = base, refId = 0) => {
    const i = c.requests.length;
    c.fire('bookMenuRefused', {name, bookId, refId});
    return c.requests[i];
  };
  c.reply = (request, body, owner = {}) => {
    const text = typeof body === 'string' ? plain + body : body;
    const ctx = Object.assign({sp, getMyFormIdInServerFormat, _model: sp.storage.ownerModel,
      refr: c.actor, value: {...request, text}}, owner);
    update.runInNewContext({ctx});
  };
  c.install();
  return c;
}
let passed = 0;
function test(label, run) {
  run();
  console.log('PASS  ' + label);
  passed++;
}
test('an unset platform key can be a function instead of undefined', () => {
  const storage = new Proxy({ownerModel: {}}, {
    get: (target, key) => key in target ? target[key] : function unset() {}
  });
  const c = client({storage});
  const first = c.read(a);
  assert.ok(first);
  assert.match(first.requestId, /^[A-Za-z0-9_-]{1,80}$/);
  c.reply(first, 'First read');
  assert.deepEqual(c.opens, [[base, shown + 'First read']]);
  c.fire('menuClose', {name: 'Book Menu'});
  storage.ownerInventorySettling = true;
  assert.equal(c.read(a), undefined);
  delete storage.ownerInventorySettling;
  delete storage.ownerModel;
  assert.equal(c.read(a), undefined);
});
test('a property update before the reader exists is harmless', () => {
  update.runInNewContext({ctx: {sp: {storage: {thornswoodWrittenBookReader: function unset() {}}}}});
});
test('refuse only the local BOOK. World references, wrong bases and unheld copies stay out', () => {
  const c = client();
  assert.deepEqual(c.refused, [[base, true]]);
  c.read(a, 0x12982008);
  c.read(a, base, 0x1234);
  c.read('Notes & letters (book 100000000016)');
  c.pack = pack(a);
  c.pack[0].baseId = 0x12982008;
  c.read(a);
  c.pack = pack(a);
  c.pack[0].extendDataList[0].push({type: 'Count', count: 0});
  c.read(a);
  c.pack = pack(a);
  c.pack[0].countDelta = 0;
  c.read(a);
  assert.deepEqual(c.requests, []);
  assert.deepEqual(c.opens, []);
});
test('only the last named copy opens, exactly once. Its plain text remains literal', () => {
  const c = client();
  const first = c.read(a), second = c.read(b);
  assert.match(first.requestId, /^[A-Za-z0-9_-]{1,80}$/);
  assert.notEqual(first.requestId, second.requestId);
  assert.equal(second.name, b);
  c.reply(first, 'One');
  c.reply(second, 'Two\r\n<font>\t& &gt; >\n🖋');
  c.reply(second, 'Two');
  c.reply(first, 'One');
  assert.deepEqual(c.opens, [[base, shown + 'Two\r\n&lt;font&gt;\t&amp; &amp;gt; &gt;\n🖋']]);
  assert.equal(c.read(a), undefined); // The open is queued but the menu is not visible yet.
  c.fire('menuOpen', {name: 'Book Menu'});
  c.menus.add('Book Menu');
  assert.equal(c.read(a), undefined);
  c.menus.clear();
  c.fire('menuClose', {name: 'Book Menu'});
  const again = c.read(a);
  c.reply(again, 'One');
  assert.deepEqual(c.opens[1], [base, shown + 'One']);
});
test('repeat reads of one copy, wrong-name replies and a denial cannot replay old words', () => {
  const c = client();
  const first = c.read(a), second = c.read(a);
  c.reply(first, 'Old');
  c.reply({...second, name: b}, 'Other copy');
  c.reply(second, 'Late');
  const denied = c.read(a);
  c.reply(denied, undefined);
  c.reply(denied, 'Late');
  assert.deepEqual(c.opens, []);
});
test('missing plugin, missing native open or a failed refusal never request or queue text', () => {
  for (const options of [{Game: {getModByName: () => 0xff}}, {setBookMenuRefused: undefined},
    {setBookMenuRefused: () => false}, {setBookMenuRefused: () => { throw new Error('hook'); }},
    {openBookWithText: undefined}]) {
    const c = client(options);
    c.read(a);
    c.reply({name: a, requestId: 'rs_1'}, 'Forged');
    assert.equal(c.requests.length + c.opens.length, 0);
    assert.ok(c.logs.length);
  }
});
test('unloaded, changing or absent owners cannot read', () => {
  for (const change of [c => { c.loaded = false; }, c => { c.actor = null; },
    c => { c.actorId = 0; }, c => { c.sp.storage.ownerInventorySettling = true; },
    c => { c.menus.add('Loading Menu'); }]) {
    const c = client();
    const request = c.read(a);
    change(c);
    c.reply(request, 'Hidden');
    c.read(b);
    assert.equal(c.requests.length, 1);
    assert.deepEqual(c.opens, []);
  }
});
test('drop stale responses across character changes, inventory changes, timeouts and other menus', () => {
  for (const change of [c => { c.actorId++; }, c => { c.sp.storage.ownerModel = {}; },
    c => { c.pack = pack(b); }, c => { c.now += 10001; }, c => c.fire('preLoadGame'),
    c => c.fire('menuOpen', {name: 'Book Menu'}), c => c.fire('menuClose', {name: 'InventoryMenu'}),
    c => c.fire('menuOpen', {name: 'Loading Menu'}), c => { c.ctx._expired = true; }]) {
    const c = client();
    const request = c.read(a);
    change(c);
    c.reply(request, 'Hidden');
    assert.deepEqual(c.opens, []);
  }
});
test('script reload leaves one listener, with no old request on the new owner', () => {
  const c = client();
  const before = c.read(a);
  c.install();
  const after = c.read(a);
  assert.equal(c.requests.length, 2);
  c.reply(before, 'Stale');
  c.reply(after, 'Fresh');
  assert.deepEqual(c.opens, [[base, shown + 'Fresh']]);
});
test('the full 60-character Unicode title and 12-digit number survive together', () => {
  const c = client();
  const title = '界'.repeat(60), name = title + ' (book 999999999999)';
  c.pack = pack(name);
  const request = c.read(name);
  assert.equal(request.name, name);
  assert.equal(request.name.length, 80);
  assert.equal(Buffer.byteLength(request.name), 200);
  const text = title + '\n\nA page.';
  c.reply(request, null, {value: {...request, text}});
  assert.deepEqual(c.opens, [[base, text]]);
});
test('malformed titles and text, unsafe controls, invalid Unicode and large pages are rejected', () => {
  const c = client();
  const end = ' (book 100000000014)';
  for (const name of ['', ' ' + end, '<b>' + end, 'X' + end + '\n', 'X (book 1234567890123)',
    'X (book 1)', 'X (book 000000000001)', 'X'.repeat(61) + end, 'X\u202e' + end, 'X\ue150' + end, 'X\ud800' + end]) {
    c.pack = pack(name);
    c.read(name);
  }
  assert.deepEqual(c.requests, []);
  c.pack = pack(a);
  for (const text of [null, 3, '', ' \n\t', 'Another title\n\nWords']) {
    const request = c.read(a);
    c.reply(request, null, {value: {...request, text}});
  }
  for (const text of ['a\0b', 'a\x9fb', 'a\u2066b', 'a\ud800b', 'a\udc00b',
    'é'.repeat(24001), '&'.repeat(9601), 'a'.repeat(48001)]) {
    c.reply(c.read(a), text);
  }
  assert.deepEqual(c.opens, []);
  const full = '🖋'.repeat(11990) + 'a'.repeat(40 - Buffer.byteLength(shown));
  assert.equal(Buffer.byteLength(shown + full), 48000);
  c.reply(c.read(a), full + 'a');
  c.reply(c.read(a), full);
  assert.deepEqual(c.opens, [[base, shown + full]]);
});
test('a refused native open is logged once and does not wedge the next read', () => {
  const c = client();
  const open = c.sp.openBookWithText;
  c.sp.openBookWithText = () => false;
  const first = c.read(a);
  c.reply(first, 'One');
  c.reply(first, 'One');
  assert.equal(c.logs.length, 1);
  c.sp.openBookWithText = open;
  c.reply(c.read(b), 'Two');
  assert.deepEqual(c.opens, [[base, shown + 'Two']]);
});
console.log(passed + ' written book reader checks passed');
