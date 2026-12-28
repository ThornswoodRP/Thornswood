'use strict';
const counted = require('../../tests/count-lines');
// #10713. Run the server's command poll and both paths that write a chat
// line. Model Node 24.21 with an idle loopback socket which the relay has
// closed while a slow turn keeps the server from reading its FIN. Advancing
// a clock here also covers a pause before connect, without a wall-clock race.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const standInEngine = require('../../tests/stand-in-engine');
const game = fs.readFileSync(path.join(__dirname, '..', 'gamemode.js'), 'utf8').replace(/\r/g, '');
function lift(signature, indent = '  ') {
  const start = game.indexOf('\n' + indent + 'function ' + signature + ' {');
  const end = game.indexOf('\n' + indent + '}', start);
  assert.ok(start >= 0 && end > start, 'missing ' + signature);
  return game.slice(start, end + indent.length + 2);
}
const code = [lift('markRun(id)'), lift('poll()'), lift('post(path, payload)'),
  lift('toProfile(profileId, text, channel)'), lift('say(actorId, text)', '')].join('\n');
const pid = 71;
const text = 'You claim Whiterun Stables. The deed is in your pack.';
function run(stale, busy, silent) {
  const writes = [], delivered = [], problems = [];
  let dispatches = 0;
  const relay = {
    request(options, receive) {
      const events = {};
      const req = {
        on(event, fn) { events[event] = fn; return req; },
        setTimeout(ms, fn) { req.idle = ms; events.timeout = fn; return req; },
        destroy() { req.destroyed = true; },
        end(body) {
          assert.equal(options.host, '127.0.0.1');
          assert.equal(options.port, 0);
          if (options.method === 'GET') {
            assert.equal(options.path, '/commands?ack=1');
            const res = {};
            receive({on(event, fn) { res[event] = fn; }});
            res.data(JSON.stringify({commands:[{id:'ask-1',text:'/claim 1a81e'}]}));
            res.end();
            return;
          }
          assert.equal(options.method, 'POST');
          assert.equal(options.headers['content-length'], Buffer.byteLength(body));
          writes.push({req, options, events, receive, body});
        }
      };
      return req;
    }
  };
  // No socket is opened. The loopback request goes to the in-memory relay.
  const ctx = { Buffer, VOICE_PORT: 0, voicePort:()=>0,
    mp: standInEngine({get: (actor, key) => {
      assert.equal(actor, 0x14);
      assert.equal(key, 'profileId');
      return pid;
    }}),
    require(name) { assert.equal(name, 'http'); return relay; },
    commandsRun:{seen:Object.create(null), order:[]}, COMMANDS_RUN_KEEP:2000,
    pollSaid(){}, relayBoot(){}, log(...args){ problems.push(args.join(' ')); },
    dispatch(cmd) {
      assert.equal(cmd.text, '/claim 1a81e');
      dispatches++;
      ctx.toProfile(pid, text);
    }
  };
  vm.runInNewContext(code, ctx);
  ctx.poll();
  ctx.say(0x14, 'À bientôt');
  for (const {req, options, events, receive, body} of writes) {
    if (stale && options.agent !== false) {
      events.error(Object.assign(new Error('closed idle socket'), {code:'ECONNRESET'}));
    } else if (busy && options.timeout && options.timeout < 3100) {
      events.timeout();
    } else {
      delivered.push([options.path, JSON.parse(body)]);
      if (silent) events.timeout();
      else receive({statusCode:204, resume(){}});
    }
  }
  assert.equal(dispatches, 1);
  assert.equal(writes.length, 3, 'no replay of a claim, receipt or acknowledgement');
  assert.deepEqual(delivered, [
    ['/say',{profileId:pid,text}],
    ['/commands/ack',{ids:['ask-1']}],
    ['/say',{profileId:pid,text:'À bientôt'}]
  ], 'each reply and the acknowledgement reach the relay once');
  for (const {req} of writes) {
    assert.equal(req.idle, 2000, 'bound the response after the connection opens');
    assert.equal(!!req.destroyed, silent, 'close only an unresponsive connection');
  }
  assert.ok(!problems.join(' ').includes(text), 'no chat contents in a failed write report');
}
run(true, false, false);
run(false, true, false);
run(true, true, true);
console.log('PASS  command reply, acknowledgement and direct chat survive a stale socket and a busy turn');
console.log('PASS  a silent relay still times out and receives no second copy');
counted.end();
