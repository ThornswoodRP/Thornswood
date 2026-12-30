// test-10989-stall-room.js
//
// #10989. A line bought or taken back whole comes off the stall while the
// pack it goes into is not saved yet, and a pack that is not saved puts it
// back as its own line. Lay out used to count only what was on the stall, so
// a full stall could take a new line in that room, the line came back on top
// of it, and the stall held 25 lines: a book like that does not read at the
// next start, and no stall opens until the file is put right by hand. Now a
// line on its way keeps its room.
//
// The book (game/market-stalls.js) is driven directly, with the sale's and
// the take back's rows in the book the way the stalls block keeps them while
// a pack is not saved (tests/test-5908-stalls-pack-first.js runs the block).
//
// Read only.
const path = require('path');
const REPO_DIR = path.join(__dirname, '..', '..');
const BOOK = require(path.join(REPO_DIR, 'game', 'market-stalls.js'));

let pass = 0, fail = 0;
function yes(what, cond) {
  if (cond) { pass++; console.log('PASS  ' + what); } else { fail++; console.log('FAIL  ' + what); }
}
function refusal(f) { try { f(); return ''; } catch (e) { return String(e && e.message || e); } }

const T = BOOK.checkTable([{ id: 'whiterun-1', hold: 'whiterun', place: 'Whiterun market', world: '3c:Skyrim.esm', pos: [0, 0, 0], reach: 200 }]);
const KEEPER = { actor: 0xff000303, profile: 303 };
const BUYER = { actor: 0xff000404, profile: 404 };
const ID = 'whiterun-1';
function full() {
  const s = BOOK.emptyState();
  BOOK.claim(s, T[ID], KEEPER, 1000, '');
  for (let i = 0; i < BOOK.MAX_LINES; i++) { BOOK.lay(s, ID, KEEPER, { baseId: 0x1000 + i, count: 1 }, { gold: 5 }); }
  return s;
}
// The row the stalls block keeps while a pack is not saved (offTheStall).
function row(kind, off, who) {
  return { kind: kind, marker: kind + '-1', human: { actor: who.actor, profile: who.profile },
           data: { id: ID, hold: 'whiterun', keeper: KEEPER, count: off.piece.count, line: off.line }, taken: [] };
}
function lines(s) { return s.stalls[ID].lines.length; }
function opens(s) { return refusal(function () { BOOK.openRegister(BOOK.saveRegister(s)); }); }

// A sale of a whole line, its buyer's pack not saved yet.
let s = full();
const sale = BOOK.sell(s, ID, s.stalls[ID].lines[0].n, 1, 'g5');
s.debits.push(row('buy', sale, BUYER));
yes('S1 a sale takes a whole line off a full stall: 23 lines on it', lines(s) === BOOK.MAX_LINES - 1);
let said = refusal(function () { BOOK.lay(s, ID, KEEPER, { baseId: 0x2000, count: 1 }, { gold: 7 }); });
yes('S2 a new line is refused while the sold line is on its way (' + said + ')',
    /24 lines at most/.test(said) && lines(s) === BOOK.MAX_LINES - 1);
yes('S3 more of a line still on the stall is laid out on that line',
    !refusal(function () { BOOK.lay(s, ID, KEEPER, { baseId: 0x1001, count: 2 }, { gold: 5 }); }) && lines(s) === BOOK.MAX_LINES - 1);
BOOK.returnToStall(s, ID, 'whiterun', sale.keeper, sale.line, 1);
s.debits = [];
yes('S4 the pack was not saved, so the line comes back: 24 lines, and the book opens (' + opens(s) + ')',
    lines(s) === BOOK.MAX_LINES && opens(s) === '');

// The sale landed instead: its row goes, and the room is free.
s = full();
const sold = BOOK.sell(s, ID, s.stalls[ID].lines[0].n, 1, 'g5');
s.debits.push(row('buy', sold, BUYER));
s.debits = [];
yes('S5 once the sale is saved its room is free, and a new line is laid out',
    !refusal(function () { BOOK.lay(s, ID, KEEPER, { baseId: 0x2000, count: 1 }, { gold: 7 }); }) && lines(s) === BOOK.MAX_LINES);

// A take back of a whole line, the keeper's pack not saved yet.
s = full();
const back = BOOK.takeBack(s, ID, KEEPER, s.stalls[ID].lines[0].n, 1);
s.debits.push(row('back', back, KEEPER));
said = refusal(function () { BOOK.lay(s, ID, KEEPER, { baseId: 0x2000, count: 1 }, { gold: 7 }); });
yes('T1 a take back of a whole line keeps its room the same way (' + said + ')', /24 lines at most/.test(said));
BOOK.returnToStall(s, ID, 'whiterun', KEEPER, back.line, 1);
s.debits = [];
yes('T2 and the line back on the stall leaves a book that opens', lines(s) === BOOK.MAX_LINES && opens(s) === '');

// A row for another stall takes no room on this one.
s = full();
const other = BOOK.sell(s, ID, s.stalls[ID].lines[0].n, 1, 'g5');
const elsewhere = row('buy', other, BUYER);
elsewhere.data.id = 'whiterun-2';
s.debits.push(elsewhere);
yes('O1 a sale on its way from another stall takes no room here',
    !refusal(function () { BOOK.lay(s, ID, KEEPER, { baseId: 0x2000, count: 1 }, { gold: 7 }); }));

console.log(pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
