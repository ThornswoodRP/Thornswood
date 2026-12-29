// test-1597-board-objects.js
//
// Every notice board the server has gets its message board object, in the
// cell or worldspace the server has it in. Issue #1597.
//
// WHY THIS EXISTS. The client put the object (ThornswoodMessageBoard, 0x593B
// in Thornswood-Content.esp) down at nine points in Tamriel written into
// game/plugins/thornswood-front.js, with no cell, the moment the page was
// ready. Raven Rock's board (#1374), seeded server side in The Retching
// Netch, had no object, nor did any board a steward walked indoors or to
// Solstheim. And placeAtMe puts the copy in the cell you are in, setPosition
// moves it within that cell: somebody who came in indoors had all nine put
// inside that room at Tamriel's numbers, and never had them outside.
//
// Since #2516 the server stands the board object itself, one per hold, and
// every game is sent it: each game placing its own copies put a new one down
// at the person every two seconds for every far town (Patrick on dev, 12 Oct).
// So no list of boards is sent to anybody, and the plugin places
// nothing; game/tests/test-2516-server-boards.js holds the server's placing.
//
// Read only.
const REPO_DIR = require('path').join(__dirname, '..', '..'); // this harness is in game\tests\, the repository is two folders up
const fs = require('fs');
const path = require('path');
const vm = require('vm');

let pass = 0, fail = 0;
function yes(what, cond) {
  if (cond) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what); }
}
function read(rel) { return fs.readFileSync(path.join(REPO_DIR, rel), 'utf8').split('\r\n').join('\n'); }

const front = read('game/plugins/thornswood-front.js');
const page = read('game/ui/thornswood-board.js');
const gm = read('game/gamemode.js');

// ---------------------------------------------------------- the old list
yes('front.js holds no list of board spots of its own (BOARD_SEEDS is gone)', front.indexOf('BOARD_SEEDS') < 0);

// --------------------------------------------- the game places none of them
{
  yes('the board page no longer hands the plugin a list of boards to place',
      page.indexOf("tell('spots ") === -1 && page.indexOf('board:spots') === -1);
  yes('and the plugin places, moves and finds no board object of its own',
      front.indexOf('function ensureBoards') === -1 &&
      front.indexOf('function boardsSet') === -1 && front.indexOf("guard('board object'") === -1 &&
      front.indexOf('0x593B') === -1);
  yes('the server stands them, and answers E on them',
      /function standBoard\(hold, anchor\)/.test(gm) && /function boardActivated\(refrId, actorId\)/.test(gm) &&
      gm.indexOf('propBoard.boardActivated(refrId, casterRefrId)') > 0);
}

console.log('');
console.log(pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
