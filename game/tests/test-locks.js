// test-locks.js
//
// The door locks stopped running sixty times a second without losing a door.
//
// From the To Do List: "The door locks re-lock every door on the list sixty
// times a second... updateOwner scripts run every frame in skymp5-client, not
// on change. Three scripts ride that channel. The swing and the skills panel
// were both fixed; the door locks were not, and deliberately, because that one
// may be LOAD BEARING... WHAT IS NEEDED is to find out whether the re-runs are
// actually what catches a late door, or whether the separate door tick that
// comment mentions already does it."
//
// IT IS LOAD BEARING, and the answer was in the file. The script's own comment
// says "a door in a cell nobody has loaded does not resolve... the tick below
// comes back to it", and there is no tick below: pushAll says "Done on a
// change rather than on a tick: a lock is changed a handful of times a day and
// there is nothing to poll for." So the re-runs were the only thing that ever
// caught a door whose cell streamed in afterwards, and a plain edge trigger
// would have left those doors unlocked with nothing anywhere to notice.
//
// So it keeps running again, on a four second heartbeat instead of every
// frame, and a CHANGE is still instant. This file runs the real script against
// a fake clock and a fake game to prove all three of those at once, because
// the failure being guarded against is a door that quietly never locks.
//
// Read only.
const REPO_DIR = require('path').join(__dirname, '..', '..'); // this harness is in game\tests\, the repository is two folders up
const fs = require('fs');
const path = require('path');
const SRC = process.env.GM || path.join(REPO_DIR, 'game', 'gamemode.js');
const CR = String.fromCharCode(13);
const src = require('../../tests/gamemode-tables.js').joined(fs.readFileSync(SRC, 'utf8')).split(CR).join('');

let pass = 0, fail = 0;
function yes(what, cond) {
  if (cond) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what); }
}

/* Lift the script builder out of the gamemode and run it. */
function lift(name) {
  const a = src.indexOf('  function ' + name + '() {');
  if (a < 0) { return null; }
  const b = src.indexOf('\n  }', a);
  return b > 0 ? src.slice(a, b + 4) : null;
}

const builder = lift('lockScript');
yes('the lock script is in the gamemode', builder !== null);

const everyM = /var LOCK_EVERY_MS = (\d+);/.exec(src);
yes('and the heartbeat is a named number', !!everyM);

if (builder && everyM) {
  const EVERY = Number(everyM[1]);
  /*
    The builder reads LOCK_EVERY_MS out of its own scope, so it is handed in
    here rather than inlined. That is the point of it being a named constant:
    change the number in the gamemode and this follows, instead of two numbers
    drifting apart and nobody noticing which one the client is using.
  */
  const body = new Function('LOCK_EVERY_MS', require('../../tests/fixtures/form-desc-helpers') + builder + '\nreturn lockScript();')(EVERY);

  /*
    A world where a door only resolves once its cell has been loaded, which is
    the whole point: getFormEx answers null for anything in a cell nobody is
    standing near.
  */
  /*
    The server sends each door by its plugin (#6245): the doors here are
    Skyrim.esm's, and the game below has it first.
  */
  function byPlugin(value) {
    if (!value || typeof value !== 'object') { return value; }
    const out = Object.assign({}, value);
    for (const k of ['shut', 'open', 'claimShut', 'own']) {
      if (Array.isArray(out[k])) {
        out[k] = out[k].map(function (id) { return typeof id === 'number' ? id.toString(16) + ':Skyrim.esm' : id; });
      }
    }
    return out;
  }
  const LOAD_ORDER = { getModByName: function (f) { return f === 'Skyrim.esm' ? 0 : 255; },
                       getLightModByName: function () { return 0xffff; } };

  function world() {
    const clock = { now: 1700000000000 };
    const loaded = {};        // form id -> true once its cell is in
    const locks = {};         // form id -> true or false, as last set
    const refuseLock = {};
    const refuseUnlock = {};
    const refuseRead = {};
    let resolves = 0, lockCalls = 0;

    const sp = {
      Game: {
        getModByName: LOAD_ORDER.getModByName, getLightModByName: LOAD_ORDER.getLightModByName,
        getFormEx: function (id) {
          resolves++;
          return loaded[id] ? { id: id } : null;
        }
      },
      ObjectReference: {
        from: function (f) {
          if (!f) { return null; }
          return {
            lock: function (on) {
              lockCalls++;
              if (on ? refuseLock[f.id] : refuseUnlock[f.id]) { throw new Error('door temporarily refused'); }
              locks[f.id] = !!on;
            },
            // A door nobody has touched reads unlocked, as vanilla ships most.
            isLocked: function () {
              if (refuseRead[f.id]) { throw new Error('door state unavailable'); }
              return !!locks[f.id];
            }
          };
        }
      }
    };

    const state = {};
    function frame(value) {
      const ctx = { value: byPlugin(value), state: state, sp: sp };
      new Function('ctx', 'Date',
        body)(ctx, { now: function () { return clock.now; } });
    }
    return {
      clock: clock, loaded: loaded, locks: locks,
      refuseLock: refuseLock, refuseUnlock: refuseUnlock, refuseRead: refuseRead, frame: frame, state: state,
      counts: function () { return { resolves: resolves, lockCalls: lockCalls }; },
      reset: function () { resolves = 0; lockCalls = 0; }
    };
  }

  const A = 0x111, B = 0x222, C = 0x333;

  // ------------------------------------------------- it still locks a door
  {
    const w = world();
    w.loaded[A] = true;
    w.frame({ shut: [A], open: [], at: 1 });
    yes('a door in a loaded cell is locked', w.locks[A] === true);
    w.frame({ shut: [], open: [A], at: 2 });
    yes('and unlocked when it stops being shut to you', w.locks[A] === false);
  }

  {
    const w = world();
    w.loaded[A] = true; w.loaded[B] = true; w.loaded[C] = true;
    w.locks[B] = true; // An authored lock was already there.
    w.frame({ shut: [A, B, C], claimShut: [A, B], open: [], at: 1 });
    yes('the ordinary claim locks its door and the separate jail lock still runs', w.locks[A] && w.locks[C]);
    w.frame({ shut: [], claimShut: [], open: [], at: 2 });
    yes('ending the claim unlocks the door the claim locked', w.locks[A] === false);
    yes('ending the claim leaves an authored lock and a jail lock alone', w.locks[B] && w.locks[C]);
  }

  {
    const w = world();
    w.loaded[A] = true;
    w.frame({ shut: [A], claimShut: [A], open: [], at: 1 });
    w.loaded[A] = false;
    const release = { shut: [], claimShut: [], open: [], at: 2 };
    w.frame(release);
    yes('a claim release does not touch an unloaded door', w.locks[A] === true);
    w.loaded[A] = true;
    w.refuseRead[A] = true;
    w.clock.now += EVERY + 1;
    w.frame(release);
    yes('an unreadable lock stays intact until the game can report its state', w.locks[A] === true);
    w.refuseRead[A] = false;
    w.refuseUnlock[A] = true;
    w.clock.now += EVERY + 1;
    w.frame(release);
    yes('a refused unlock leaves the released lock pending', w.locks[A] === true);
    w.refuseUnlock[A] = false;
    w.clock.now += EVERY + 1;
    w.frame(release);
    yes('the released lock opens when the streamed door accepts it', w.locks[A] === false);
    w.reset();
    w.clock.now += EVERY + 1;
    w.frame(release);
    yes('a completed release does not keep polling the former claim', w.counts().resolves === 0);
  }

  {
    const w = world();
    w.loaded[A] = true;
    w.frame({ shut: [A], claimShut: [A], open: [], at: 1 });
    w.frame({ shut: [], open: [], at: 2 });
    yes('a payload without the ordinary claim list cannot release a lock by omission', w.locks[A] === true);
    w.frame({ shut: [A], claimShut: [], open: [], at: 3 });
    yes('a lock still controlled by the current jail list stays shut', w.locks[A] === true);
    w.frame({ shut: [], claimShut: [], open: [], at: 4 });
    yes('a door adopted by another lock authority stays outside claim cleanup', w.locks[A] === true);
  }

  {
    const w = world();
    w.loaded[A] = true;
    const claimed = { shut: [A], claimShut: [A], open: [], at: 1 };
    w.frame(claimed);
    w.locks[A] = false;
    w.refuseLock[A] = true;
    w.clock.now += EVERY + 1;
    w.frame(claimed);
    yes('a failed re-lock stays on the authoritative shut list', globalThis.__thornswoodPropertyShut[A] === true);
    w.refuseLock[A] = false;
    w.frame({ shut: [], claimShut: [], open: [A], at: 2 });
    w.locks[A] = true;
    w.frame({ shut: [], claimShut: [], open: [], at: 3 });
    yes('an explicit successful unlock retires the old claim lock', w.locks[A] === true);
  }

  // --------------------------------------------- and it stops doing it constantly
  {
    const w = world();
    w.loaded[A] = true; w.loaded[B] = true;
    w.frame({ shut: [A, B], open: [], at: 1 });
    const first = w.counts().lockCalls;
    yes('the first frame does the work', first === 2);

    w.reset();
    for (let i = 0; i < 240; i++) { w.frame({ shut: [A, B], open: [], at: 1 }); }
    yes('four seconds of frames at sixty a second do nothing at all',
        w.counts().lockCalls === 0 && w.counts().resolves === 0);
  }

  /*
    ------------------------------------------------- THE ONE THAT MATTERS

    A door whose cell was not loaded when the list arrived. Nothing on the
    server ever pushes again, so if the script does not come back to this by
    itself the door is unlocked for the rest of the session and nothing
    anywhere says so.
  */
  {
    const w = world();
    w.frame({ shut: [C], open: [], at: 1 });
    yes('a door in a cell nobody has loaded cannot be locked yet',
        w.locks[C] === undefined);

    // The person walks over there. The cell streams in. The server says
    // nothing, because a lock has not changed.
    w.loaded[C] = true;
    for (let i = 0; i < 60; i++) { w.frame({ shut: [C], open: [], at: 1 }); }
    yes('and a second of frames does not lock it, because it is on a heartbeat',
        w.locks[C] === undefined);

    w.clock.now += EVERY;
    w.frame({ shut: [C], open: [], at: 1 });
    yes('but the heartbeat comes back for it', w.locks[C] === true);
  }

  // ------------------------------------------------ a change is still instant
  {
    const w = world();
    w.loaded[A] = true;
    w.frame({ shut: [], open: [A], at: 1 });
    yes('starting unlocked', !w.locks[A]);

    // Somebody locks it. The server pushes a new list, a moment later.
    w.clock.now += 50;
    w.frame({ shut: [A], open: [], at: 2 });
    yes('locking a door reaches you on the next frame, not in four seconds',
        w.locks[A] === true);

    // And the other way.
    w.clock.now += 50;
    w.frame({ shut: [], open: [A], at: 3 });
    yes('and so does unlocking it', w.locks[A] === false);
  }

  /*
    ----------------------------- THE HEARTBEAT LEAVES A RIGHT DOOR ALONE (#963)

    lock() fires the game's lockChanged event even when the door is already
    that way, and the front plugin answers each one with a log line and a
    blockActivation. The dev log of 28 September has the same open door
    "opened" twice every four seconds, 408 ms of the frame in 30 s, worst
    229 ms. So a heartbeat over doors already right calls lock() not at all,
    and a door that went wrong in between (a lock picked open) is still fixed.
  */
  {
    const w = world();
    w.loaded[A] = true; w.loaded[B] = true;
    w.frame({ shut: [A], open: [B], at: 1 });
    yes('the first pass locks the shut door and leaves the open one, already open, alone',
        w.locks[A] === true && w.locks[B] === undefined && w.counts().lockCalls === 1);
    w.reset();
    for (let beat = 0; beat < 15; beat++) {         // a minute of heartbeats
      w.clock.now += EVERY;
      w.frame({ shut: [A], open: [B], at: 1 });
    }
    yes('a minute of heartbeats over doors already right calls lock() no times (' +
        w.counts().lockCalls + ')', w.counts().lockCalls === 0);
    w.locks[A] = false;                              // picked open
    w.locks[B] = true;                               // somebody else's script locked it
    w.clock.now += EVERY;
    w.frame({ shut: [A], open: [B], at: 1 });
    yes('and a door that went wrong between beats is put right on the next one',
        w.locks[A] === true && w.locks[B] === false && w.counts().lockCalls === 2);
  }

  /*
    ------------------- ONE LOCK FOR BOTH HALVES OF A LOAD DOOR (#7029)

    The game keeps a single lock for the two halves of a door that
    teleports. A tester's main session of 27 Nov had twelve property doors
    come back "opened" twice on every heartbeat, all closed, two of them the
    inside halves of their pairs, which no shut list names: the shut list
    locked the way in, the open list found the way out reading locked (the
    same lock) and unlocked it, every four seconds, and the door never held.

    This world shares one lock between each pair, counts every lock() (each
    one is a lockChanged event in the game) and has a person who stands
    somewhere: in the street (an exterior cell of Tamriel), in the hall (the
    house's interior cell), or inside a walled town's own worldspace.
  */
  {
    const STREET = 0x3c001, TAMRIEL = 0x3c, HALL = 0x5001, TOWN_CELL = 0x7001, TOWN = 0x7000, YARD = 0x3c002;
    const FRONT_IN = 0x6f0, FRONT_OUT = 0x6f1, BACK_IN = 0x6b0, BACK_OUT = 0x6b1, ROOM = 0x671;
    const GATE_IN = 0x6a0, GATE_OUT = 0x6a1;
    const CELLAR_DOWN = 0x6c0, CELLAR_UP = 0x6c1, CELLAR = 0x5002;
    function pairWorld() {
      const clock = { now: 1700000000000 };
      const lockOf = {};   // door -> the key of the lock it shares
      const locked = {};   // lock key -> true or false
      const where = {};    // door -> { cell, interior, world }
      function pair(a, b) { lockOf[a] = lockOf[b] = 'p' + a; }
      pair(FRONT_IN, FRONT_OUT); pair(BACK_IN, BACK_OUT); pair(GATE_IN, GATE_OUT); pair(CELLAR_DOWN, CELLAR_UP);
      lockOf[ROOM] = 'r';  // a room's own door, no teleport
      where[FRONT_IN] = { cell: STREET, interior: false, world: TAMRIEL };
      where[BACK_IN] = { cell: YARD, interior: false, world: TAMRIEL };
      where[FRONT_OUT] = where[BACK_OUT] = where[ROOM] = where[CELLAR_DOWN] = { cell: HALL, interior: true, world: 0 };
      where[CELLAR_UP] = { cell: CELLAR, interior: true, world: 0 };
      where[GATE_IN] = { cell: STREET, interior: false, world: TAMRIEL };
      where[GATE_OUT] = { cell: TOWN_CELL, interior: false, world: TOWN };
      const me = { at: { cell: STREET, interior: false, world: TAMRIEL } };
      let calls = 0;
      function cellObj(c, interior) { return { getFormID: function () { return c; }, isInterior: function () { return interior; } }; }
      function worldObj(wd) { return wd ? { getFormID: function () { return wd; } } : null; }
      const sp = {
        Game: {
          getModByName: LOAD_ORDER.getModByName, getLightModByName: LOAD_ORDER.getLightModByName,
          getFormEx: function (id) { return lockOf[id] ? { id: id } : null; },
          getPlayer: function () {
            return { getParentCell: function () { return cellObj(me.at.cell, me.at.interior); },
                     getWorldSpace: function () { return worldObj(me.at.world); } };
          }
        },
        ObjectReference: {
          from: function (f) {
            if (!f) { return null; }
            return {
              lock: function (on) { calls++; locked[lockOf[f.id]] = !!on; },
              isLocked: function () { return !!locked[lockOf[f.id]]; },
              getParentCell: function () { return cellObj(where[f.id].cell, where[f.id].interior); },
              getWorldSpace: function () { return worldObj(where[f.id].world); }
            };
          }
        }
      };
      const state = {};
      function frame(value) {
        new Function('ctx', 'Date', body)({ value: byPlugin(value), state: state, sp: sp },
          { now: function () { return clock.now; } });
      }
      function beat(value) { clock.now += EVERY; frame(value); }
      return { clock: clock, me: me, frame: frame, beat: beat, isLocked: function (d) { return !!locked[lockOf[d]]; },
               setLocked: function (d, on) { locked[lockOf[d]] = on; },
               calls: function () { return calls; }, reset: function () { calls = 0; } };
    }
    const hex = function (id) { return id.toString(16) + ':Skyrim.esm'; };
    // What the server sends a stranger for one locked house: its two doors in
    // shut, its three ways out open, and the house as a side group.
    const house = { shut: [FRONT_IN, BACK_IN], claimShut: [FRONT_IN, BACK_IN], open: [FRONT_OUT, BACK_OUT, ROOM],
      sides: [{ shut: [hex(FRONT_IN), hex(BACK_IN)], out: [hex(FRONT_OUT), hex(BACK_OUT), hex(ROOM)], in: hex(HALL) }], at: 1 };

    {
      const w = pairWorld();
      w.frame(house);
      yes('from the street a locked house\'s doors in lock, and their halves in the hall with them',
          w.isLocked(FRONT_IN) && w.isLocked(FRONT_OUT) && w.isLocked(BACK_IN) && w.isLocked(BACK_OUT));
      yes('  and the published shut list names the doors in', !!globalThis.__thornswoodPropertyShut[FRONT_IN] &&
          !!globalThis.__thornswoodPropertyShut[BACK_IN]);
      w.reset();
      for (let i = 0; i < 15; i++) { w.beat(house); }
      yes('a minute of heartbeats in the street calls lock() no times, so no lockChanged at all (' + w.calls() + ')',
          w.calls() === 0);
      yes('  and the lock holds', w.isLocked(FRONT_IN) && w.isLocked(BACK_IN));

      // Picked open from the street: the next beat locks it again, once.
      w.setLocked(FRONT_IN, false);
      w.reset();
      w.beat(house);
      yes('a door in picked open is locked again on the next beat, with one call', w.isLocked(FRONT_IN) && w.calls() === 1);

      // Walking in. The cell change runs the script on that frame.
      w.me.at = { cell: HALL, interior: true, world: 0 };
      w.reset();
      w.clock.now += 50;
      w.frame(house);
      yes('standing in the hall, the pairs open at once, so nobody is shut in',
          !w.isLocked(FRONT_OUT) && !w.isLocked(BACK_OUT) && !w.isLocked(FRONT_IN));
      yes('  and the doors in are off the published shut list, so the unlock is no pick',
          !globalThis.__thornswoodPropertyShut[FRONT_IN] && !globalThis.__thornswoodPropertyShut[BACK_IN]);
      w.reset();
      for (let i = 0; i < 15; i++) { w.beat(house); }
      yes('a minute of heartbeats inside calls lock() no times (' + w.calls() + ')', w.calls() === 0);

      // Walking out again, through the back door.
      w.me.at = { cell: YARD, interior: false, world: TAMRIEL };
      w.reset();
      w.clock.now += 50;
      w.frame(house);
      yes('walking out locks the house behind them on that frame, once a door in',
          w.isLocked(FRONT_IN) && w.isLocked(BACK_IN) && w.calls() === 2);
      w.frame({ shut: [], claimShut: [], open: [], sides: [], at: 2 });
      yes('and a claim that ends still unlocks the doors its lock was put on', !w.isLocked(FRONT_IN) && !w.isLocked(BACK_IN));
    }

    {
      // A room's own door inside the house, with a lock of the game's, opens
      // from inside the house, where it is.
      const w = pairWorld();
      w.setLocked(ROOM, true);
      w.frame(house);
      yes('a room\'s own door is left alone while they are outside the house', w.isLocked(ROOM));
      w.me.at = { cell: HALL, interior: true, world: 0 };
      w.clock.now += 50;
      w.frame(house);
      yes('  and opened once they stand in the house', !w.isLocked(ROOM));
    }

    {
      // A town gate: its outer leaf in Tamriel, its inner leaf in the town's
      // own worldspace, and a property name that is no cell.
      const gate = { shut: [GATE_IN], claimShut: [GATE_IN], open: [GATE_OUT],
        sides: [{ shut: [hex(GATE_IN)], out: [hex(GATE_OUT)], in: 'gate:test-main' }], at: 1 };
      const w = pairWorld();
      w.frame(gate);
      w.reset();
      for (let i = 0; i < 15; i++) { w.beat(gate); }
      yes('a locked town gate holds from outside the walls with no calls (' + w.calls() + ')',
          w.isLocked(GATE_IN) && w.calls() === 0);
      w.me.at = { cell: TOWN_CELL, interior: false, world: TOWN };
      w.clock.now += 50;
      w.frame(gate);
      yes('  and opens for somebody inside the town', !w.isLocked(GATE_IN) && !w.isLocked(GATE_OUT));
      w.reset();
      for (let i = 0; i < 15; i++) { w.beat(gate); }
      yes('  with no calls while they stay there (' + w.calls() + ')', w.calls() === 0);
    }

    {
      // A cellar that is its own claim, whose way up belongs to the house
      // above: no way out in its group, so inside is its own cell.
      const cellar = { shut: [CELLAR_DOWN], claimShut: [CELLAR_DOWN], open: [],
        sides: [{ shut: [hex(CELLAR_DOWN)], out: [], in: hex(CELLAR) }], at: 1 };
      const w = pairWorld();
      w.me.at = { cell: HALL, interior: true, world: 0 };
      w.frame(cellar);
      yes('a locked cellar is locked from the hall above', w.isLocked(CELLAR_DOWN) && w.isLocked(CELLAR_UP));
      w.me.at = { cell: CELLAR, interior: true, world: 0 };
      w.clock.now += 50;
      w.frame(cellar);
      yes('  and opens for somebody standing in it', !w.isLocked(CELLAR_UP));
    }

    {
      // Not knowing where they are is outside: the doors in stay locked.
      const w = pairWorld();
      w.me.at = { cell: HALL, interior: true, world: 0 };
      const broken = Object.assign({}, house);
      w.frame(broken);
      w.me.at = null;
      w.clock.now += 50;
      let threw = false;
      try { w.frame(broken); } catch (e) { threw = true; }
      yes('a person whose place cannot be read is treated as outside, and nothing throws',
          !threw && w.isLocked(FRONT_IN));
    }
  }

  /*
    ------------------------------------------ AND IT FAILS THE SAFE WAY ROUND

    ctx.state is the client's, and a client that does not supply it gets the
    old behaviour: every frame, correct and expensive. A door that is not
    locked is a house anybody can walk into, so that is the right way to fail.
  */
  {
    const clock = { now: 1 };
    const locks = {};
    let calls = 0;
    const sp = {
      Game: { getFormEx: function (id) { return { id: id }; },
              getModByName: LOAD_ORDER.getModByName, getLightModByName: LOAD_ORDER.getLightModByName },
      ObjectReference: {
        from: function (f) { return { lock: function (on) { calls++; locks[f.id] = !!on; } }; }
      }
    };
    for (let i = 0; i < 5; i++) {
      new Function('ctx', 'Date', body)(
        { value: byPlugin({ shut: [A], open: [], at: 1 }), state: null, sp: sp },
        { now: function () { return clock.now; } });
    }
    yes('a client with nowhere to remember does it every time, as it always did',
        calls === 5 && locks[A] === true);
  }

  // ------------------------------------------------ rubbish in, nothing out
  {
    const w = world();
    let threw = false;
    try {
      w.frame(null);
      w.frame({});
      w.frame({ shut: null });
      w.frame({ shut: [A], open: null, at: 9 });
    } catch (e) { threw = true; }
    yes('a missing or broken list is ignored rather than thrown', !threw);
  }

  // --------------------------------------- and the server stamps what it sends
  {
    const push = src.slice(src.indexOf('  function push(actorId, profileId) {'),
                           src.indexOf('  function pushAll() {'));
    yes('the server stamps each push, or a change could not be told from a repeat',
        /v\.at = Date\.now\(\);/.test(push));
    /*
      The claim this whole change rests on. If somebody ever adds a tick that
      re-pushes, the heartbeat becomes redundant and this comment is where they
      will find out why it was there.
    */
    yes('and it still pushes on a change rather than on a tick',
        /Done on a change rather than on a tick/.test(src));
  }
}

/*
  ============================== A LOCK KEEPS PEOPLE OUT AND NEVER SHUTS THEM IN

  Entry 330, step 1. Both halves of a front door answer with the house in
  BUILDING_BY_DOOR, so shutFor locked the inside half as well, and a guest or
  a burglar inside when the holder locked up found every way out locked. The
  refusal in onActivate then refused the same door if the client lock had not
  run. Measured against doors.json on 24 September: 3,326 of the 4,891 doors
  stand inside their own building, in 812 of the 852 buildings, and 124 more
  stand in a room, a cellar or a lodging, whose only road to open ground is
  through the building.

  This runs the real shutFor, mayPass and doorsOf, and the real refusal lifted
  out of onActivate, against a small house, and then checks the generated
  table against doors.json.
*/
function liftFn(name) {
  const a = src.indexOf('  function ' + name + '(');
  if (a < 0) { return null; }
  const b = src.indexOf('\n  }\n', a);
  return b > 0 ? src.slice(a, b + 4) : null;
}

{
  // One house. Its front and back doors each have a half on the street and a
  // half in the hall, there is a bedroom door inside, and a cellar whose only
  // way out is the door up into the hall.
  const HOUSE = 'h:Test.esp', CELLAR = 'c:Test.esp';
  const BY = {
    'f0:Test.esp': HOUSE,   // front door, the half on the street
    'f1:Test.esp': HOUSE,   // front door, the half in the hall
    'b0:Test.esp': HOUSE,   // back door, the half in the yard
    'b1:Test.esp': HOUSE,   // back door, the half in the kitchen
    'r1:Test.esp': HOUSE,   // the bedroom door, inside
    'c0:Test.esp': CELLAR,  // down into the cellar, standing in the hall
    'c1:Test.esp': HOUSE    // up out of the cellar into the hall
  };
  const OUT = { 'f1:Test.esp': 1, 'b1:Test.esp': 1, 'r1:Test.esp': 1, 'c1:Test.esp': 1 };
  const ID = { 'f0:Test.esp': 0xf0, 'f1:Test.esp': 0xf1, 'b0:Test.esp': 0xb0,
               'b1:Test.esp': 0xb1, 'r1:Test.esp': 0x71, 'c0:Test.esp': 0xc0,
               'c1:Test.esp': 0xc1 };
  const HOLDER = 7, STRANGER = 9, KEYED = 11;
  const PID = { 0x107: HOLDER, 0x109: STRANGER, 0x111: KEYED };

  const parts = ['wayOut', 'mayPass', 'shutFor', 'doorsOf', 'isPublicDungeon'].map(liftFn);
  yes('wayOut is in the gamemode', !!parts[0]);
  yes('and the lock and access policy functions are in the gamemode', parts.slice(1).every(Boolean));

  function town(locked, jailLock, dungeon = false) {
    const claims = {};
    claims[HOUSE] = { by: HOLDER, name: 'Holder', locked: locked };
    // No jail in this town: the cells (#502) are tests/test-502-jail-cells.js.
    return new Function('g', 'BUILDING_BY_DOOR', 'WAY_OUT', 'claims', 'holderOf', 'holdsKey',
      'holdsDeed', 'idOf', 'jailHoldOf', 'cellLists', 'holdsMasterKey',
      // No jail and no road to one in this town, so no guard passes (#5969):
      // game/tests/test-5969-jail-road.js holds that.
      // Nobody here claimed storage (#9505): tests/test-7471-storage-claims.js holds that.
      'var doorIndex = null;\nfunction guardsPass() { return false; }\nfunction storageHeldBy() { return []; }\n' + parts.filter(Boolean).join('\n') +
      '\nreturn { shutFor: shutFor, mayPass: mayPass,' +
      ' wayOut: typeof wayOut === "function" ? wayOut : null };')(
      { __thornswoodDungeonLoot: { tierOf: b => dungeon && b === HOUSE ? 1 : 0 } }, BY, OUT, claims,
      function (b) { return claims[b] || null; },
      function (actorId, b) { return actorId === 0x111 && b === HOUSE; },
      function () { return false; },
      function (d) { return ID[d] || 0; },
      function () { return null; },
      function (profileId, shut) { if (jailLock) shut.push('502:Test.esp'); },
      // 0x113 carries the house's working master key (#2254).
      function (actorId, b) { return actorId === 0x113 && b === HOUSE; });
  }
  // Each door by its plugin (#6245), as the table names it.
  function ids(list) { return list.slice().sort().join(','); }
  function same(list, want) { return ids(list) === ids(want); }

  if (parts[1] && parts[2] && parts[3]) {
    {
      const M = town(true);
      const m = M.shutFor(0x113, 13);
      yes('somebody carrying its master key finds no door of it locked (#2254)',
          m.shut.length === 0 && M.mayPass(0x113, 13, HOUSE) === true);
    }
    const T = town(true);
    const s = T.shutFor(0x109, STRANGER);
    const dungeonLock = town(true, false, true).shutFor(0x109, STRANGER);
    yes('an old claim at a public dungeon creates no door locks',
        dungeonLock.shut.length === 0 && dungeonLock.claimShut.length === 0);
    yes('a stranger finds both doors in from outside locked, and only those',
        same(s.shut, ['f0:Test.esp', 'b0:Test.esp']));
    const withJail = town(true, true).shutFor(0x109, STRANGER);
    yes('the server labels only ordinary claim locks for release tracking',
        withJail.shut.includes('502:Test.esp') && same(withJail.claimShut, ['f0:Test.esp', 'b0:Test.esp']));
    yes('and every way out of the house open, so nobody inside is shut in',
        same(s.open, ['f1:Test.esp', 'b1:Test.esp', 'r1:Test.esp', 'c1:Test.esp']));
    yes('the door up out of the cellar is one of them',
        s.open.indexOf('c1:Test.esp') !== -1 && s.shut.indexOf('c1:Test.esp') === -1);
    yes('and the cellar door, which is its own building nobody holds, is left alone',
        s.open.indexOf('c0:Test.esp') === -1 && s.shut.indexOf('c0:Test.esp') === -1);

    yes('the house goes to the stranger as one side group: its doors in, its ways out, itself (#7029)',
        Array.isArray(s.sides) && s.sides.length === 1 && s.sides[0].in === HOUSE &&
        same(s.sides[0].shut, ['f0:Test.esp', 'b0:Test.esp']) &&
        same(s.sides[0].out, ['f1:Test.esp', 'b1:Test.esp', 'r1:Test.esp', 'c1:Test.esp']));
    yes('  and with the jail lock, the group still holds only the claim\'s doors',
        withJail.sides.length === 1 && same(withJail.sides[0].shut, ['f0:Test.esp', 'b0:Test.esp']));

    const h = T.shutFor(0x107, HOLDER);
    yes('the holder gets no side group, because nothing is shut to them', h.sides.length === 0);
    yes('the holder still finds every door of the house open', h.shut.length === 0 &&
        same(h.open, ['f0:Test.esp', 'f1:Test.esp', 'b0:Test.esp', 'b1:Test.esp',
                      'r1:Test.esp', 'c1:Test.esp']));
    const k = T.shutFor(0x111, KEYED);
    yes('and so does somebody carrying the key', k.shut.length === 0);

    const U = town(false);
    yes('a claim nobody has locked shuts nothing, as before',
        U.shutFor(0x109, STRANGER).shut.length === 0);

    /*
      THE SECOND HALF, the refusal in onActivate, lifted out and run with the
      same house. It is the half a client that did not lock the door meets, so
      it has to agree with the list above or a way out is open on the client
      and refused by the server.
    */
    const at = src.indexOf('const shutTo = prop.buildingOf(doorDesc);');
    const end = at >= 0 ? src.indexOf('\n        }\n', at) : -1;
    yes('the refusal is in onActivate', at >= 0 && end > at);
    if (at >= 0 && end > at) {
      const told = [];
      const refusal = new Function('prop', 'mp', 'casterRefrId', 'doorDesc', 'notify', 'say',
        'log', src.slice(at, end + 10) + '\nreturn true;');
      const prop = {
        buildingOf: function (d) { return BY[d] || null; },
        mayPass: T.mayPass, wayOut: T.wayOut,
        nameOf: function () { return 'the house'; }
      };
      const mp = { get: function (id, k) { return k === 'profileId' ? (PID[id] || 0) : null; } };
      function press(actor, door) {
        return refusal(prop, mp, actor, door, function (id, text) { told.push(text); },
                       function () { }, function () { });
      }
      yes('a stranger pressing the street half of the front door is refused',
          press(0x109, 'f0:Test.esp') === false && /locked and you have no key/.test(told[0] || ''));
      yes('a stranger pressing the hall half walks out', press(0x109, 'f1:Test.esp') === true);
      yes('and out of the back door', press(0x109, 'b1:Test.esp') === true);
      yes('and up out of the cellar', press(0x109, 'c1:Test.esp') === true);
      yes('and through the bedroom door', press(0x109, 'r1:Test.esp') === true);
      yes('the holder is not refused anywhere', press(0x107, 'f0:Test.esp') === true);
    }
  }

  // ------------------------------------------------ the table the server carries
  const wayM = /const WAY_OUT = (\{.*\});/.exec(src);
  const byM = /const BUILDING_BY_DOOR = (\{.*\});/.exec(src);
  const nameM = /const BUILDING_NAME = (\{.*\});/.exec(src);
  // The gamemode reads it from game/gamemode-tables (#5191).
  yes('WAY_OUT is generated into game/gamemode-tables and the gamemode reads it',
      !!wayM && fs.existsSync(require('../../tests/gamemode-tables.js').file('WAY_OUT')));
  let doorsJson = null;
  try { doorsJson = JSON.parse(fs.readFileSync(path.join(REPO_DIR, 'game', 'data', 'doors.json'), 'utf8')); }
  catch (e) { doorsJson = null; }
  yes('doors.json is readable', !!doorsJson);
  if (wayM && byM && nameM && doorsJson) {
    const WAY = JSON.parse(wayM[1]), ALL = JSON.parse(byM[1]), NAME = JSON.parse(nameM[1]);
    const placed = doorsJson.doors, cells = doorsJson.cells;
    let stray = 0;
    for (const d in WAY) { if (!Object.prototype.hasOwnProperty.call(ALL, d)) { stray++; } }
    yes('every way out is a door of a building the server knows', stray === 0);

    let inside = 0, insideMissed = 0, street = 0, streetOut = 0;
    const streetDoors = [];
    for (const d in ALL) {
      const r = placed[d];
      if (!r) { continue; }
      if (r.cell === ALL[d]) { inside++; if (!WAY[d]) { insideMissed++; } }
      const c = cells[r.cell];
      if (c && !c.interior) { street++; streetDoors.push(d); if (WAY[d]) { streetOut++; } }
    }
    yes('every door standing inside its own building is a way out (' + inside + ' of them)',
        inside > 3000 && insideMissed === 0);
    if (!Object.hasOwn(doorsJson, 'sites')) {
      yes('and not one of the ' + street + ' doors on open ground is, so a lock still keeps people out',
          street > 900 && streetOut === 0);
    } else {
      const sites = doorsJson.sites || {};
      // These established paired gates retain their exact entry/exit sides.
      const townSides = {
        '1b1f1:Skyrim.esm': ['gate:whiterun-main', false],
        '1b1f3:Skyrim.esm': ['gate:whiterun-main', true],
        '42283:Skyrim.esm': ['gate:riften-main', true],
        '42284:Skyrim.esm': ['gate:riften-main', false],
        '42285:Skyrim.esm': ['gate:riften-main', true],
        '42286:Skyrim.esm': ['gate:riften-main', false],
      };
      const passage = { 'exterior-gateway': { count: 0, missed: 0 }, standalone: { count: 0, missed: 0 } };
      let ingress = 0, ingressOut = 0;
      for (const d of streetDoors) {
        const site = sites[ALL[d]], town = townSides[d];
        if (town && ALL[d] === town[0]) { continue; }
        // An interior site's passageOnly flag cannot exempt its street side.
        if (site && site.passageOnly === true && Object.hasOwn(passage, site.kind)) {
          passage[site.kind].count++;
          if (!WAY[d]) { passage[site.kind].missed++; }
        } else {
          ingress++;
          if (WAY[d]) { ingressOut++; }
        }
      }
      yes('established exterior ingress keeps its locks (' + ingress + ' doors)', ingress > 900 && ingressOut === 0);
      for (const kind of Object.keys(passage)) {
        yes('every new passage-only ' + kind + ' leaf stays passable (' + passage[kind].count + ')',
            passage[kind].count > 0 && passage[kind].missed === 0);
      }
      yes('all six established town-gate leaves keep their exact entry/exit sides',
          Object.entries(townSides).every(([d, side]) => streetDoors.includes(d) && ALL[d] === side[0] &&
            sites[side[0]]?.kind === 'established-gateway' && !!WAY[d] === side[1]));
    }

    // A Hearthfire cellar, where a guest is most likely to be when the holder
    // locks up, and the Winking Skeever's lower cellar, two rooms down.
    function cellNamed(n) {
      for (const c in cells) { if (cells[c].name === n) { return c; } }
      return null;
    }
    function upOutOf(room, into) {
      for (const d in ALL) {
        if (placed[d] && placed[d].cell === room && NAME[ALL[d]] === into) { return d; }
      }
      return null;
    }
    const windstad = upOutOf(cellNamed('Windstad Manor, Cellar'), 'Windstad Manor');
    yes('the door up out of Windstad Manor\'s cellar is a way out', !!windstad && !!WAY[windstad]);
    const lower = upOutOf(cellNamed('Winking Skeever Lower Cellar'), 'Winking Skeever Cellar');
    const upper = upOutOf(cellNamed('Winking Skeever Cellar'), 'The Winking Skeever');
    yes('and both doors up out of the Winking Skeever\'s cellars',
        !!lower && !!WAY[lower] && !!upper && !!WAY[upper]);
  }
}

console.log('');
console.log(pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
