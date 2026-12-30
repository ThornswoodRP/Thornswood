// test-10996-sales-deleted.js
//
// #10996. The traders' Sales record kept each trade's character by name only,
// and nothing let it go, so a deleted character stayed named on staff's Sales
// tab for good, and neither the release of deleted characters nor
// Delete-Person.ps1 could find the row. Now each row keeps who traded (form
// id and profile) beside the name given then, and the merchants' part of the
// release takes both off every row of theirs.
//
// The record's own code out of game/gamemode.js, and Delete-Person.ps1's own
// count of what names a character. Read only (a folder of its own under the
// temp folder, removed at the end).
'use strict';
const fs = require('fs'), os = require('os'), path = require('path');
const standInEngine = require('../../tests/stand-in-engine');
const REPO = path.join(__dirname, '..', '..');
const gm = fs.readFileSync(path.join(REPO, 'game', 'gamemode.js'), 'utf8').split('\r').join('');
const a = gm.indexOf('\nvar SALES_KEPT = 40;'), z = gm.indexOf('\nfunction installMerchantTrading(env) {', a);
const createSalesBook = new Function('require', gm.slice(a, z) + '\nreturn createSalesBook;')(require);
const ps = fs.readFileSync(path.join(REPO, 'scripts', 'vps', 'Delete-Person.ps1'), 'utf8').split('\r').join('');
const ra = ps.indexOf('function refs(v, P, id, A) {'), rz = ps.indexOf('\nfunction logLinesNaming', ra);
const refKey = /const REF_KEY = [^\n]+/.exec(ps)[0];
const refs = new Function(refKey + '\n' + ps.slice(ra, rz) + '\nreturn refs;')();
const released = new RegExp(/const RELEASED = \/([^\n]+)\/i;/.exec(ps)[1], 'i');

let pass = 0, fail = 0;
function yes(what, cond) { if (cond) { pass++; console.log('PASS  ' + what); } else { fail++; console.log('FAIL  ' + what); } }

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tw-10996-'));
const file = path.join(dir, 'merchant-sales.json');
const BRYNJA = 0xff000a01, ONUND = 0xff000a02, TRADER = 0x1a2b3;
const people = { [BRYNJA]: { appearance: { name: 'Brynja Iron-Hand' }, profileId: 5001 },
                 [ONUND]: { appearance: { name: 'Onund' }, profileId: 5002 } };
let refuse = false;
const mp = standInEngine({
  getDescFromId: id => id.toString(16) + ':Skyrim.esm',
  get: (id, k) => { if (!people[id]) { throw new Error('no such form'); } return people[id][k]; },
  writeFileWhole: (p, t) => { if (refuse) { throw new Error('the disk is full'); } fs.writeFileSync(p, t); }
});
const book = createSalesBook({ file, mp, log: () => {} });
book.add({ merchantId: TRADER, actorId: BRYNJA, verb: 'sell', count: 3, name: 'Iron Ore', gold: 21 });
book.add({ merchantId: TRADER, actorId: ONUND, verb: 'buy', count: 1, name: 'Bread', gold: 2 });
const saved = JSON.parse(fs.readFileSync(file, 'utf8'));
yes('S1 a row keeps the name given at the time and who traded', saved[TRADER.toString(16) + ':Skyrim.esm'][1].who === 'Brynja Iron-Hand' &&
    JSON.stringify(saved[TRADER.toString(16) + ':Skyrim.esm'][1].by) === JSON.stringify({ actor: BRYNJA, profile: 5001 }));
yes('S2 Delete-Person counts the record as one the server lets go, and finds her row in it',
    released.test('merchant-sales.json') && refs(saved, new Set([5001]), '123456789012345678', new Set([BRYNJA])) === 1);

const GONE = { actor: id => id === BRYNJA, profile: p => p === 5001 };
refuse = true;
let r = book.release(GONE);
yes('S3 a record that cannot be written is not let go, so the part runs again', r.saved === false &&
    book.read(TRADER).some(row => row.who === 'Brynja Iron-Hand'));
refuse = false;
delete people[BRYNJA];
r = book.release(GONE);
const reread = createSalesBook({ file, mp, log: () => {} }).read(TRADER);
yes('S4 the release takes her name and who off her row and writes it (' + JSON.stringify(r.counts) + ')',
    r.saved === true && r.counts.sales === 1 && reread.length === 2 && reread[1].who === 'Somebody' && reread[1].by === null &&
    !/Brynja/.test(fs.readFileSync(file, 'utf8')));
yes('S5 somebody else\'s row stays as it was', reread[0].who === 'Onund' && reread[0].by.profile === 5002);
r = book.release(GONE);
yes('S6 a second release finds nothing of hers', r.saved === true && r.counts.sales === 0);
r = book.release({ actor: () => false, profile: p => p === 5002 });
yes('S7 a release by profile alone finds that profile\'s rows', r.saved === true && r.counts.sales === 1 && book.read(TRADER)[0].who === 'Somebody');

// The NPC startup reads the record before the merchants' part and hands it to the trading.
const st = gm.slice(gm.indexOf('// NPC SERVER STARTUP BEGIN'), gm.indexOf('// NPC SERVER STARTUP END'));
const ask = st.indexOf("globalThis.__thornswoodRelease('merchants',releaseMerchants)");
yes('N1 the startup reads the Sales record, lets go of it in the merchants\' part, and hands it to the trading',
    st.indexOf('MERCHANT_TRADING.createSalesBook(') > 0 && st.indexOf('MERCHANT_TRADING.createSalesBook(') < ask &&
    st.indexOf('salesBook.release(who)') > 0 && ask < st.indexOf('salesBook: salesBook') &&
    gm.indexOf('var salesBook = env.salesBook || createSalesBook(') > 0);

fs.rmSync(dir, { recursive: true, force: true });
console.log(pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
