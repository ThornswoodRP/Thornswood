'use strict';
// #4566. Exercise the real journal commands, receipt and reader callback.
// No server, game or network is needed. The native menu has its own test.
const fs = require('fs'), path = require('path');
const standIn = require('../../tests/stand-in-server');
const t = standIn.checks(), yes = t.yes;
const w = standIn.world({name:'4566-writing',settings:{thornswoodServer:'main'}});
const cell = '3c:Skyrim.esm', custom = '24001:Thornswood-Content.esp';
const record = '982008:Thornswood-Content.esp';
const paper = w.idOf('33761:Skyrim.esm'), ink = w.idOf('4c3c6:Skyrim.esm'), book = w.idOf(record);
const author = w.person(0xff004566, {profileId:1020,name:'Asta',cell,pos:[0,0,0]});
const reader = w.person(0xff004567, {profileId:1021,name:'Bren',cell,pos:[0,0,0]});
const desk = 0xff004568;
w.record(record, 'BOOK', {editorId:'ThornswoodWrittenBook'});
w.record(custom, 'FURN');
w.record('33761:Skyrim.esm','MISC');
w.record('4c3c6:Skyrim.esm','MISC');
const dir = path.join(w.dir, 'private', 'written-books');
const rows = actor => w.prop(actor, 'inventory').entries;
const journal = actor => w.prop(actor, 'thornswoodSocialJournals');
const deskView = actor => journal(actor)?.writingDesk;
const social = () => w.box().__thornswoodSocial;
const receipt = actor => w.mp().getInventoryReceipt(actor);
let serial = 0;
function command(actor, rest) {
  w.say(actor, '/journal ' + rest);
  w.run(2200);
  return deskView(actor);
}
function open(actor) {
  const request = 'show' + (++serial);
  const snap = command(actor, 'desk ' + request);
  if (!snap || snap.result.request !== request) throw Error('Missing desk reply');
  return snap;
}
function action(actor, verb, id) {
  const state = open(actor);
  return command(actor, [verb, id, 'act' + (++serial), state.token].join(' '));
}
function read(actor, name) {
  const request = 'read' + (++serial);
  w.mp()._twReadWrittenBook(actor, request, name);
  const result = w.prop(actor, 'thornswoodWrittenBookRead');
  return result && result.requestId === request ? result : null;
}
function run() {
  yes('the whole gamemode loads', w.boot());
  if (!w.loaded()) { console.log(w.loadError()); return; }
  w.arrive(author); w.arrive(reader); w.run(30000);
  const j = social().newJournal(author, 'Sky & sea').journal;
  const page = 'Snow, 雪 and stars.\n  <literal> & a tab\t🌙';
  social().writePage(author, j.id, '', 'First', '\uE101'+page+'\uE111\uE150');
  social().writePage(author, j.id, '', 'Last', 'The end.');
  const first = social().stateOf(author).journals[0].pages[0];
  social().pinJournal(author, j.id, first.id, false);
  social().share(author, j.id, '', 1021, 'read');
  w.give(author, paper, 3); w.give(author, ink, 3);
  w.give(author, ink, 1, {name:'Painted inkwell'});
  const before = JSON.stringify(rows(author));
  const away = command(author, 'desk test1');
  yes('a desk request answers only the requesting journal, even away from desks',
      !!away && away.result.request === 'test1' && !away.near && !deskView(reader));
  if (!away) return;
  w.ref(desk, {base:custom, cell, pos:[70,0,0], type:'FURN'});
  const ready = open(author);
  yes('a working custom desk shows the two usable supplies', ready.near && ready.ink === 3 && ready.paper === 3);
  w.moveTo(author, cell, [1000,0,0]);
  yes('walking away after opening prevents a debit', !command(author,'bind '+j.id+' far '+ready.token).result.ok &&
      JSON.stringify(rows(author)) === before);
  w.moveTo(author, cell, [0,0,0]);
  w.row(desk).isDisabled = true;
  yes('disabled furniture does not count', !open(author).near);
  w.row(desk).isDisabled = false;
  w.row(desk).worldOrCellDesc = 'b:Skyrim.esm';
  yes('a desk in a different cell is out of reach', !open(author).near);
  w.row(desk).worldOrCellDesc = cell;
  w.row(desk).baseDesc = 'ea33b:Skyrim.esm';
  yes('an original writing table is also recognised', open(author).near);
  w.give(reader, paper, 1); w.give(reader, ink, 1);
  yes('reading a shared journal gives no right to bind it', !action(reader, 'bind', j.id).result.ok &&
      !w.count(reader, book) && w.count(reader, paper) === 1);
  const previousUser = open(author);
  const guid = w.mp().getUserGuid;
  w.mp().getUserGuid = () => 'different-session';
  yes('a different user session cannot see the previous desk state',
      w.box().__thornswoodWrittenBooks.view(author) === null);
  w.mp().getUserGuid = guid;
  yes('a token from a previous session stays invalid',
      !command(author,'bind '+j.id+' stale '+previousUser.token).result.ok && JSON.stringify(rows(author)) === before);
  const old = open(author);
  social().writePage(author, j.id, first.id, 'First', page + '!');
  const changed = command(author,'bind '+j.id+' changed '+old.token);
  yes('a page changed after preview must be reviewed before binding',
      changed.result.request === 'changed' && !changed.result.ok && !changed.token &&
      /refresh/i.test(changed.result.message) && JSON.stringify(rows(author)) === before);
  const again = command(author,'bind '+j.id+' again '+(changed.token || old.token));
  yes('neither the failed order nor its replay signs off on the changed pages',
      again.result.request === 'again' && !again.result.ok && !again.token &&
      JSON.stringify(rows(author)) === before && !fs.existsSync(dir));
  social().writePage(author, j.id, first.id, 'First', '\uE101'+page+'\uE111\uE150');
  const named = open(author);
  const heard = w.heard(author).length;
  const originalSet = w.mp().set;
  w.mp().set = function (actor, key, value) {
    if (actor === author && key === 'thornswoodSocial') throw Error('rename refused');
    return originalSet.call(this, actor, key, value);
  };
  try { command(author, 'title '+j.id+' Unconfirmed'); }
  finally { w.mp().set = originalSet; }
  yes('a rejected name change is reported and leaves the old title in the book and the panel',
      w.heardSince(author, heard).some(line => /journal name could not be saved/i.test(line)) &&
      w.prop(author,'thornswoodSocial').journals[0].title === 'Sky & sea' &&
      journal(author).journals[0].title === 'Sky & sea' &&
      journal(author).refused?.what === 'title' && !journal(author).unconfirmedJournals.includes(j.id));
  command(author, 'title '+j.id+' New   name');
  const renamed = command(author, 'bind '+j.id+' renamed '+named.token);
  yes('a confirmed new title needs its own review even when the pages are unchanged',
      journal(author).journals[0].title === 'New name' && !renamed.result.ok && !renamed.token &&
      JSON.stringify(rows(author)) === before && !fs.existsSync(dir));
  command(author, 'title '+j.id+' Sky & sea');
  // An applied-then-throw exposes the new words through readback before
  // persistence is confirmed. Even a fresh preview must refuse those words.
  function applyThenThrow(actor, key, value) {
    const result = originalSet.call(this, actor, key, value);
    if (actor === author && key === 'thornswoodSocial') throw Error('write applied before save failed');
    return result;
  }
  w.mp().set = applyThenThrow;
  try { command(author, 'title '+j.id+' Not yet saved'); }
  finally { w.mp().set = originalSet; }
  const blockedName = action(author, 'bind', j.id);
  yes('even a fresh desk cannot bind a name applied before the save failed',
      journal(author).journals[0].title === 'Not yet saved' && journal(author).refused?.what === 'title' &&
      !blockedName.result.ok && /unconfirmed/.test(blockedName.result.message) &&
      JSON.stringify(rows(author)) === before && !fs.existsSync(dir));
  command(author, 'title '+j.id+' Sky & sea');
  yes('a different confirmed title releases the desk',
      journal(author).journals[0].title === 'Sky & sea' && !journal(author).unconfirmedJournals.includes(j.id));
  w.mp().set = applyThenThrow;
  try {
    const message = social().writePageExact(author, j.id, first.id, 'First', 'Unconfirmed ink');
    yes('the applied page is visible but unconfirmed',
        /could not be confirmed/.test(message) && social().findJournal(social().read(author),j.id).pages[0].text === 'Unconfirmed ink' &&
        social().journalView(author).unconfirmedJournals.includes(j.id));
  } finally { w.mp().set = originalSet; }
  const blocked = action(author,'bind',j.id);
  yes('the server refuses an unconfirmed journal even with a current preview and no editor',
      !blocked.result.ok && /unconfirmed/.test(blocked.result.message) &&
      JSON.stringify(rows(author)) === before && !fs.existsSync(dir));
  const restored = social().writePageExact(author, j.id, first.id, 'First', '\uE101'+page+'\uE111\uE150');
  yes('a confirmed record removes the server block', restored === '' && !social().journalView(author).unconfirmedJournals.length);
  const blank = social().newJournal(author, 'Blank').journal;
  yes('blank journals are refused without consuming anything',
      !action(author,'bind',blank.id).result.ok && JSON.stringify(rows(author)) === before);
  const unsafeTitle = social().newJournal(author, '<font>').journal;
  social().writePage(author, unsafeTitle.id, '', 'Bad', 'Ink');
  yes('a name cannot add inventory markup', !action(author,'bind',unsafeTitle.id).result.ok &&
      JSON.stringify(rows(author)) === before);
  const long = social().newJournal(author, 'Long').journal;
  for (let i = 0; i < 3; i++) social().writePage(author,long.id,'','Page','&'.repeat(4000));
  const over = action(author,'bind',long.id);
  yes('escaped text over the supported length is refused whole', !over.result.ok &&
      over.result.message.includes('too long') && JSON.stringify(rows(author)) === before);
  const validate = w.mp().validateInventoryTransaction;
  w.mp().validateInventoryTransaction = function (pack) {
    if (pack.entries.some(entry => entry.baseId === book)) throw Error('inventory too large');
    return validate(pack);
  };
  const full = action(author,'bind',j.id);
  w.mp().validateInventoryTransaction = validate;
  yes('a native pack limit is reported before writing or spending anything',
      !full.result.ok && full.result.message.includes('room') &&
      JSON.stringify(rows(author)) === before && !fs.existsSync(dir));
  // A plugin can occupy a slot even before its BOOK is in that build.
  const earlier = open(author);
  const unspent = receipt(author);
  w.record(record, '');
  const absent = command(author, 'bind '+j.id+' missing '+earlier.token);
  yes('a missing BOOK at payment leaves pages private, pack and receipt intact',
      !absent.result.ok && !absent.token && !fs.existsSync(dir) &&
      receipt(author) === unspent && JSON.stringify(rows(author)) === before);
  for (const [type, editorId, flags] of [
    ['MISC','ThornswoodWrittenBook',0], ['BOOK','OtherBook',0],
    ['BOOK','ThornswoodWrittenBook',0x20], ['BOOK','ThornswoodWrittenBook',0x800]
  ]) {
    w.record(record, type, {editorId, flags});
    const unusable = open(author);
    yes('a different or unavailable book cannot issue a binding token '+type+' '+editorId+' '+flags,
        !unusable.result.ok && !unusable.token);
  }
  w.record(record, 'BOOK', {editorId:'ThornswoodWrittenBook'});
  const saved = JSON.stringify(w.prop(author,'thornswoodSocial'));
  const nonDestructive = open(author);
  const soc = social(), readState = soc.read;
  soc.read = () => null;
  const unavailable = command(author,'bind '+j.id+' unavailable '+nonDestructive.token);
  soc.read = readState;
  yes('an unavailable journal cannot be initialized or bound from the desk',
      !unavailable.result.ok && !unavailable.token && JSON.stringify(w.prop(author,'thornswoodSocial')) === saved &&
      !fs.existsSync(dir) && receipt(author) === unspent && JSON.stringify(rows(author)) === before);
  // Exercise the real reader, including the private read inside the panel push.
  // A failing getter must never make a working setter write a fresh record.
  const checked = open(author), get = w.mp().get;
  let failedReads = 0, socialWrites = 0;
  w.mp().get = function (actor, key) {
    if (actor === author && key === 'thornswoodSocial') {
      failedReads++;
      throw Error('journal unavailable');
    }
    return get.apply(this, arguments);
  };
  w.mp().set = function (actor, key) {
    if (actor === author && key === 'thornswoodSocial') socialWrites++;
    return originalSet.apply(this, arguments);
  };
  try {
    command(author, 'bind '+j.id+' failedRead '+checked.token);
    const failed = w.box().__thornswoodWrittenBooks.view(author);
    yes('an unreadable social record invalidates the order even when no panel can be sent',
        failed?.result.request === 'failedRead' && !failed.result.ok && !failed.token);
    command(author, 'desk failedCheck');
    command(author, 'title '+j.id+' Unreadable');
    social().push(author, true);
  } finally { w.mp().get = get; w.mp().set = originalSet; }
  yes('failed engine reads cannot reset journals or friends, publish a book or spend supplies',
      failedReads > 0 && !socialWrites && JSON.stringify(w.prop(author,'thornswoodSocial')) === saved &&
      !fs.existsSync(dir) && receipt(author) === unspent && JSON.stringify(rows(author)) === before);
  const recovered = open(author);
  yes('a fresh check after an outage recovers the saved pages',
      recovered.result.ok && recovered.token && recovered.token !== checked.token &&
      journal(author).journals[0].pages[0].text === first.text);
  const reserved = open(author);
  yes('a desk request belongs to one character',
      !command(reader,'bind '+j.id+' wrong '+reserved.token).result.ok);
  w.give(author, paper, 1, {name:'Special paper'});
  const snap = open(author);
  const bind = 'BIND '+j.id+' bound '+snap.token;
  const bindGold = w.count(author, 0xf);
  const held = command(author, bind);
  yes('binding issues one physical book in the same transaction as the materials',
      held.result.ok && held.result.request === 'bound' && held.books.length === 1 &&
      held.paper === 2 && held.ink === 2 && w.count(author, book) === 1);
  yes('the author neither gains nor loses gold by binding a new book', w.count(author, 0xf) === bindGold);
  if (!held.result.ok) { console.log('FAIL  '+held.result.message); return; }
  const written = rows(author).find(x => x.baseId === book);
  const id = held.books[0].id;
  const expected = 'Sky & sea\n\nFirst\n'+page+'\n\nLast\nThe end.';
  const text = read(author, written.name);
  yes('the pack label identifies the immutable copy', written.name === 'Sky & sea (book '+id+')' &&
      held.books[0].title === 'Sky & sea' && held.books[0].count === 1);
  yes('the private entry includes the exact saved words, without sharing rights, notes or pins',
      text && text.text === expected && text.name === written.name &&
      Object.keys(JSON.parse(fs.readFileSync(path.join(dir,id+'.json'),'utf8'))).sort().join() === 'id,text,title,version');
  const bookFile = path.join(dir,id+'.json');
  const storedWords = fs.readFileSync(bookFile, 'utf8');
  const alternate = path.join(dir, 'alternate.json');
  fs.writeFileSync(alternate, storedWords.replace('The end.', 'Other words.'));
  const originalOpen = fs.openSync;
  let opened;
  try {
    fs.openSync = function (file, flags, mode) {
      if (path.resolve(file) === path.resolve(bookFile)) {
        opened = originalOpen(alternate, flags, mode);
        return opened;
      }
      return originalOpen(file, flags, mode);
    };
    yes('the reader refuses a different file opened under the same book number',
        !read(author, written.name) && opened !== undefined);
  } finally {
    fs.openSync = originalOpen;
  }
  let released = false;
  try { fs.fstatSync(opened); } catch (e) { released = e.code === 'EBADF'; }
  yes('the reader releases a rejected file handle', released);
  fs.writeFileSync(bookFile, storedWords + ' '.repeat(100001));
  yes('a valid record over the storage limit is refused', !read(author, written.name));
  fs.writeFileSync(bookFile, storedWords);
  const heldPass = w.box().__thornswoodPassHeld;
  w.box().__thornswoodPassHeld = pid => pid === 1020;
  yes('a character waiting for the join pass cannot read a book', !read(author,written.name));
  w.box().__thornswoodPassHeld = heldPass;
  w.record(record, 'BOOK', {editorId:'AnotherBook'});
  yes('a reused form does not reveal a book by its old number', !read(author,written.name));
  w.record(record, 'BOOK', {editorId:'ThornswoodWrittenBook'});
  const issued = receipt(author);
  command(author, bind);
  command(author, 'bind '+j.id+' forged '+snap.token);
  yes('one press can only buy one book', receipt(author) === issued && w.count(author, book) === 1);
  yes('custom ingredients and original journal survive', rows(author).some(e => e.name === 'Painted inkwell') &&
      social().stateOf(author).journals[0].pages[0].text === '\uE101'+page+'\uE111\uE150');
  const readerAt = w.heard(reader).length, authorAt = w.heard(author).length;
  yes('knowing a title and number does not grant a read or a copy',
      !read(reader, written.name) && !action(reader,'copy',id).result.ok && w.count(reader,paper) === 1);
  const refusal = 'This copy cannot be read.';
  yes('only the reader hears the refusal, once',
      w.heardSince(reader, readerAt).filter(line => line === refusal).length === 1 &&
      !w.heardSince(author, authorAt).includes(refusal));
  w.give(reader, book, 1, {name:'Other (book '+id+')'});
  yes('a renamed book cannot reveal the original or be copied',
      !read(reader,'Other (book '+id+')') && !action(reader,'copy',id).result.ok);
  social().writePage(author,j.id,first.id,'Changed','Not the bound text');
  const second = action(author,'bind',j.id);
  yes('two books with the same title can have different contents',
      second.result.ok && second.books.length === 2 && second.books[0].id !== second.books[1].id &&
      read(author,written.name)?.text === expected);
  // Use the actual two-party trade. Selecting by line number must preserve
  // which of the same-title copies was put up and the price in gold.
  w.give(reader, 0xf, 12);
  const windowOf = actor => w.prop(actor, 'thornswoodTrade') || {};
  function trade(actor, line) { w.say(actor, line); w.run(500); }
  trade(author, '/trade '+reader.toString(16));
  trade(reader, '/yes');
  const line = (windowOf(author).pack || []).find(x => x.n === written.name);
  yes('the numbered book can be picked in the trade window', !!line);
  if (!line) return;
  const paid = w.count(author, 0xf);
  trade(author,'/trade add #'+line.p+' 1');
  trade(reader,'/trade gold 5');
  trade(author,'/trade agree '+windowOf(author).offerVersion);
  trade(reader,'/trade agree '+windowOf(reader).offerVersion);
  yes('the two accepted offers transfer the exact copy in exchange for gold',
      !windowOf(reader).open && w.count(author,0xf) === paid + 5 && w.count(author,book) === 1);
  yes('the new owner can read, the former holder no longer can',
      read(reader,written.name)?.text === expected && !read(author,written.name));
  const fileCount = fs.readdirSync(dir).length;
  const notes = social().newJournal(reader, 'Notes').journal;
  social().writePage(reader, notes.id, '', 'Old', 'Reviewed');
  const copying = open(reader);
  social().writePage(reader, notes.id, '', 'New', 'Not yet reviewed');
  const copyGold = w.count(reader, 0xf);
  const copy = command(reader, 'copy '+id+' copying '+copying.token);
  yes('copying takes one of each and stacks the same numbered book without another file',
      copy.result.ok && copy.books.find(b => b.id === id)?.count === 2 &&
      !w.count(reader,paper) && !w.count(reader,ink) && fs.readdirSync(dir).length === fileCount);
  yes('the reader neither gains nor loses gold by copying onto a stack', w.count(reader, 0xf) === copyGold);
  w.give(reader, paper, 1);
  w.give(reader, ink, 1);
  const changedWhileCopying = command(reader, 'bind '+notes.id+' afterCopy '+copy.token);
  yes('a completed copy refreshes the pack without approving other changed pages',
      copy.token && !changedWhileCopying.result.ok && /saved pages/i.test(changedWhileCopying.result.message) &&
      !changedWhileCopying.token && w.count(reader, paper) === 1 && w.count(reader, ink) === 1);
  w.row(reader).inventory.entries = rows(reader).filter(e => e.baseId !== ink);
  yes('missing ink leaves the paper in the pack', !action(reader,'copy',id).result.ok && w.count(reader,paper) === 1);
  w.row(reader).inventory.entries = rows(reader).filter(e => e.baseId !== paper);
  w.give(reader, ink, 1);
  yes('missing paper leaves the ink in the pack', !action(reader,'copy',id).result.ok && w.count(reader,ink) === 1);
  w.give(reader, paper, 1);
  const cas = w.mp().compareAndSetInventory;
  const unsafe = JSON.stringify(rows(reader));
  w.mp().compareAndSetInventory = () => false;
  const refused = action(reader,'copy',id);
  yes('a concurrent pack change cannot leave half a debit', !refused.result.ok && JSON.stringify(rows(reader)) === unsafe);
  w.mp().compareAndSetInventory = function (...args) {
    cas.apply(this,args);
    // Native KeepReferences can move referenced pieces to the back of
    // the pack. That reordering must not stop trading after a saved edit.
    w.row(reader).inventory.entries = rows(reader).reverse();
    throw Error('after commit');
  };
  const sent = action(reader,'copy',id);
  w.mp().compareAndSetInventory = cas;
  yes('an exception after publication is read back without retrying',
      sent.result.ok && sent.books.find(b => b.id === id)?.count === 3 && !w.count(reader,ink));
  const settings = w.mp().getServerSettings();
  const originalDir = settings.privDir;
  const carry = JSON.stringify(rows(author));
  settings.privDir = path.join(settings.dataDir,'books');
  yes('served storage is refused before binding',
      !action(author,'bind',j.id).result.ok && JSON.stringify(rows(author)) === carry &&
      !fs.existsSync(path.join(w.dir,settings.privDir,'written-books')));
  settings.privDir = originalDir;
  const write = w.mp().writeFileWhole;
  w.mp().writeFileWhole = function (f, bytes) {
    if (f.includes('written-books')) throw Error('register unavailable');
    return write(f,bytes);
  };
  yes('failed binding storage leaves the pack untouched',
      !action(author,'bind',j.id).result.ok && JSON.stringify(rows(author)) === carry);
  w.mp().writeFileWhole = write;
  // The setter may throw after the atomic inventory edit. When the next
  // receipt read also fails, neither a retry nor a refund is justified.
  const last = open(author), receiptReader = w.mp().getInventoryReceipt;
  const lostOrder = 'bind '+j.id+' lostReceipt '+last.token;
  const booksBefore = w.count(author, book), inkBefore = w.count(author, ink), paperBefore = w.count(author, paper);
  let hideReceipt = false, commits = 0, lost;
  w.mp().getInventoryReceipt = function (actor) {
    if (actor === author && hideReceipt) { hideReceipt = false; throw Error('receipt unavailable'); }
    return receiptReader.apply(this, arguments);
  };
  w.mp().compareAndSetInventory = function (...args) {
    if (args[0] !== author || !cas.apply(this, args)) return false;
    commits++;
    hideReceipt = true;
    throw Error('after binding');
  };
  try {
    lost = command(author, lostOrder);
    command(author, lostOrder);
  } finally {
    w.mp().compareAndSetInventory = cas;
    w.mp().getInventoryReceipt = receiptReader;
  }
  yes('an unreadable receipt cannot authorize another bind or spend twice on replay',
      lost.result.request === 'lostReceipt' && !lost.result.ok && !lost.token &&
      /check your pack/i.test(lost.result.message) && commits === 1 && !hideReceipt &&
      w.count(author, book) === booksBefore + 1 && w.count(author, ink) === inkBefore - 1 &&
      w.count(author, paper) === paperBefore - 1);
  const beforeRestart = open(reader);
  yes('the server can restart',w.restart().loaded);
  w.arrive(reader); w.run(30000);
  yes('the physical book still reads after restart', read(reader,written.name)?.text === expected);
  w.give(reader, paper, 1); w.give(reader, ink, 1);
  const expired = command(reader, 'copy '+id+' oldSession '+beforeRestart.token);
  yes('a preview from before the restart cannot spend or issue a new token',
      beforeRestart.token && !expired.result.ok && !expired.token &&
      w.count(reader, paper) === 1 && w.count(reader, ink) === 1);
  fs.writeFileSync(path.join(dir, id+'.json'), '{bad');
  yes('corrupt words never show a different book or cost supplies',
      !read(reader,written.name) && !action(reader,'copy',id).result.ok && w.count(reader,paper) === 1);
}
try { run(); } finally { t.done(w); }
