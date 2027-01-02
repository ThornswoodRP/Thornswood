'use strict';
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const root = path.resolve(__dirname, '../..');
const chat = fs.readFileSync(path.join(root, 'game/ui/thornswood-chat.js'), 'utf8');
const front = fs.readFileSync(path.join(root, 'game/plugins/thornswood-front.js'), 'utf8').replace(/\r\n/g, '\n');
let passed = 0, failed=0;
function check(name, run) { try { run(); passed++; console.log('PASS ' + name); } catch(e) { failed++; console.log('FAIL '+name+': '+e.message); } }
function page(brokenLog, brokenFront) {
  let now = 1000000, next = 1, wallOffset = 0;
  const timers = new Map(), sockets = [], lines = [], asks = [], logs = [], reports = [];
  function add(fn, ms, every) { const id = next++; timers.set(id, {fn, at: now + ms, every}); return id; }
  function advance(ms) {
    const end = now + ms;
    for (;;) {
      const due = [...timers].filter(([,t]) => t.at <= end).sort((a,b) => a[1].at-b[1].at)[0];
      if (!due) break;
      now = due[1].at;
      if (due[1].every) due[1].at += due[1].every; else timers.delete(due[0]);
      due[1].fn();
    }
    now = end;
  }
  class Socket {
    constructor(url, protocols) { this.readyState=0; this.token=protocols[1]; this.sent=[]; sockets.push(this); }
    send(text) { this.sent.push(JSON.parse(text)); }
    close() { this.readyState=2; } // Browser close events arrive asynchronously.
    finishClose() { this.readyState=3; if(this.onclose)this.onclose({}); }
    open() { this.readyState=1; if(this.onopen)this.onopen({}); }
    admit() { this.open(); this.say({t:'welcome',peer:sockets.indexOf(this)+1}); }
    say(data) { if(this.onmessage)this.onmessage({data:JSON.stringify(data)}); }
  }
  const window = {
    THORNSWOOD:{host:'h',profileId:7,name:'Tester',base:'https://example.invalid/voice',token:'initial'},
    thornswoodChat:{add(parts){lines.push(parts.map(p=>p.text).join(''));}},
    skyrimPlatform:{sendMessage(to,what){
      if(String(what).startsWith('token? '))asks.push(what);
      if(to==='thornswood-front' && String(what).startsWith('[chat] heartbeat ')) {
        if(brokenFront)throw Error('no front log');
        reports.push(Array.from(arguments));
      }
    }}
  };
  vm.runInNewContext(chat, {window,WebSocket:Socket,Date:{now:()=>now+wallOffset},performance:{now:()=>now},
    console:{log:text=>{if(brokenLog)throw Error('no log sink');logs.push(text);}},Math,JSON,Object,Array,Number,String,isFinite,parseInt,
    setTimeout:(fn,ms)=>add(fn,ms,0),clearTimeout:id=>timers.delete(id),
    setInterval:(fn,ms)=>add(fn,ms,ms),clearInterval:id=>timers.delete(id)});
  return {window,sockets,lines,asks,logs,reports,advance,adjustWall(ms){wallOffset+=ms;}};
}
for(const [sink,noConsole,noFront] of [['console',true,false],['front',false,true],['both',true,true]]) {
  check('chat recovers even if close reporting fails at ' + sink, () => {
    const p=page(noConsole,noFront); p.sockets[0].admit(); p.advance(100000);
    assert(p.lines.some(l=>l.includes('Chat lost its connection')));
    assert(p.asks.includes('token? 7'));
    p.window.thornswoodNet.setToken('after-log-failed');
    assert.equal(p.sockets[1].token,'after-log-failed');
    assert.equal(p.logs.filter(l=>l.startsWith('[chat] heartbeat ')).length,noConsole?0:1);
    assert.equal(p.reports.length,noFront?0:1);
    const status = p.window.thornswoodNet.state();
    assert.equal(status.missedConsoleReports,Number(noConsole));
    assert.equal(status.missedSessionReports,Number(noFront));
  });
}
check('an unavailable socket counter cannot prevent the next connection', () => {
  const p=page(), socket=p.sockets[0]; socket.admit();
  Object.defineProperty(socket,'bufferedAmount',{get(){throw Error('socket disposed');}});
  p.advance(76000);
  assert.equal(socket.readyState,2);
  assert.equal(p.window.thornswoodNet.state().missedConsoleReports,1);
  assert.equal(p.window.thornswoodNet.state().missedSessionReports,1);
  assert.deepEqual(p.asks,['token? 7']);
  p.window.thornswoodNet.setToken('next-connection');
  assert.equal(p.sockets[1].token,'next-connection');
});
for(const jump of [60000,-60000]) {
  check('a wall clock adjustment of '+jump+' ms leaves the chat deadline and counters alone', () => {
    const p=page(), socket=p.sockets[0]; socket.admit();
    p.advance(5000); socket.say({t:'pong'});
    p.adjustWall(jump);
    p.advance(70000);
    assert.equal(socket.readyState,1); // exactly 70s since the last message
    p.advance(25000);
    assert.equal(socket.readyState,2);
    const s=JSON.parse(p.logs.find(l=>l.startsWith('[chat] heartbeat ')).slice(17));
    assert.equal(s.ageMs,100000);
    assert.equal(s.rxAgeMs,95000);
    assert.equal(s.txAgeMs,25000);
    assert.equal(s.pingTx,3);
    assert.equal(s.pongRx,1);
  });
}
check('a stalled chat handshake retires before a fresh attempt and cannot take it over', () => {
  const p=page(), old=p.sockets[0];
  const lateOpen=old.onopen, lateMessage=old.onmessage;
  p.adjustWall(3600000);
  p.advance(70000);
  assert.equal(old.readyState,0);
  assert.deepEqual(old.sent,[]);
  assert.deepEqual(p.asks,[]);
  p.advance(5000); // first heartbeat past the opening deadline
  assert.equal(old.readyState,2);
  assert.deepEqual(p.asks,[]);
  const summary=JSON.parse(p.reports[0][1].slice(17));
  assert.equal(summary.reason,'open_timeout');
  assert.equal(summary.ageMs,75000);
  assert.equal(summary.pingTx,0);
  assert.strictEqual(summary.pingQueuedAgeMs,null);
  assert.strictEqual(summary.pongReadAgeMs,null);
  p.advance(1000);
  assert.deepEqual(p.asks,['token? 7']);
  p.window.thornswoodNet.setToken('initial');
  assert.equal(p.sockets.length,1);
  p.window.thornswoodNet.setToken('fresh-session');
  const current=p.sockets[1]; current.admit();
  lateOpen({});
  lateMessage({data:JSON.stringify({t:'welcome',peer:99})});
  old.finishClose();
  p.advance(25000);
  assert.deepEqual(old.sent,[]);
  assert.deepEqual(current.sent.map(m=>m.t),['join','ping']);
  assert.equal(p.window.thornswoodNet.peer(),2);
  assert.equal(p.reports.length,1);
  assert.equal(p.asks.length,1);
});
check('an open socket needs its welcome even if other messages arrive', () => {
  const p=page(), socket=p.sockets[0];
  p.advance(30000); socket.open();
  for(const peer of [0,-1,1.5,'3',true,null,2147483648]) {
    socket.say({t:'welcome',peer});
    assert.equal(p.window.thornswoodNet.isUp(),false);
  }
  p.advance(65000); socket.say({t:'pong'});
  p.advance(5000);
  assert.equal(socket.readyState,1); // 70s since open, 100s since creation
  p.advance(25000);
  assert.equal(socket.readyState,2);
  assert.deepEqual(socket.sent.map(m=>m.t),['join']);
  const reports=p.logs.filter(l=>l.startsWith('[chat] heartbeat ')).map(l=>JSON.parse(l.slice(17)));
  assert.equal(reports.length,1);
  assert.equal(reports[0].reason,'no_welcome');
  assert.equal(reports[0].peer,0);
  assert(reports[0].rxAgeMs<70000, 'the pong is recent even though admission timed out');
  assert.equal(p.window.thornswoodNet.isUp(),false);
  p.advance(1000); // first backoff, before an unanswered token request repeats
  assert.deepEqual(p.asks,['token? 7']);
  p.window.thornswoodNet.setToken('fresh-session');
  const replacement=p.sockets[1]; replacement.admit(); socket.finishClose();
  assert.equal(p.window.thornswoodNet.peer(),2);
  assert.equal(p.reports.length,1);
});
check('welcome starts the joined heartbeat with a fresh deadline', () => {
  const p=page(), socket=p.sockets[0]; socket.open();
  const welcomes=[];
  p.window.thornswoodNet.on(m=>{if(m.t==='welcome')welcomes.push(m.peer);});
  p.advance(65000); socket.say({t:'welcome',peer:3});
  socket.say({t:'welcome',peer:4});
  assert.deepEqual(welcomes,[3]);
  assert.equal(p.window.thornswoodNet.peer(),3);
  p.advance(60000);
  assert(p.window.thornswoodNet.isUp());
  assert.equal(socket.sent.filter(m=>m.t==='ping').length,3);
});
check('a silent chat reports its peer and heartbeat counters once without payloads', () => {
  const p=page(), socket=p.sockets[0]; socket.admit();
  p.advance(25000); socket.say({t:'pong'});
  p.advance(100000);
  const reports=p.logs.filter(l=>l.startsWith('[chat] heartbeat ')).map(l=>JSON.parse(l.slice(17)));
  assert.equal(reports.length,1);
  assert.equal(reports[0].reason,'silent');
  assert.equal(reports[0].peer,1);
  assert.equal(reports[0].pongRx,1);
  assert(reports[0].pingTx>0 && reports[0].rxAgeMs>=70000);
  assert.deepEqual(Object.keys(reports[0]).sort(),
    ['event','reason','peer','ageMs','rxAgeMs','pingTx','pongRx','pingQueuedAgeMs','pongReadAgeMs',
     'rxMessages','txMessages','txAgeMs','bufferedBytes','closeCode','clean'].sort());
  assert.deepEqual(p.reports,[['thornswood-front',p.logs.find(l=>l.startsWith('[chat] heartbeat '))]]);
});
check('ordinary traffic cannot hide when chat last queued a ping or heard its answer', () => {
  const p=page(), socket=p.sockets[0]; socket.admit();
  p.advance(25000); p.advance(500); socket.say({t:'pong'});
  p.advance(24500); // second ping, no reply
  p.adjustWall(-3600000);
  p.advance(12000); socket.say({t:'pos',who:[]});
  p.advance(1000); p.window.thornswoodNet.typed('private message');
  p.advance(2000); socket.finishClose();
  const report=JSON.parse(p.reports[0][1].slice(17));
  assert.equal(report.pingTx,2);
  assert.equal(report.pongRx,1);
  assert.equal(report.pingQueuedAgeMs,15000);
  assert.equal(report.pongReadAgeMs,39500);
  assert.equal(report.txAgeMs,2000);
  assert.equal(report.rxAgeMs,3000);
  assert(!p.reports[0][1].includes('private message'));
  p.window.thornswoodNet.setToken('next');
  const other=p.sockets[1]; other.admit(); other.finishClose();
  const next=JSON.parse(p.reports[1][1].slice(17));
  assert.strictEqual(next.pingQueuedAgeMs,null);
  assert.strictEqual(next.pongReadAgeMs,null);
});
check('a failed browser send leaves the last queued ping alone', () => {
  const p=page(), socket=p.sockets[0]; socket.admit();
  p.advance(25000);
  socket.send=()=>{throw Error('closed');};
  p.advance(32500); socket.finishClose();
  const report=JSON.parse(p.reports[0][1].slice(17));
  assert.equal(report.pingTx,1);
  assert.equal(report.pingQueuedAgeMs,32500);
  assert.strictEqual(report.pongReadAgeMs,null);
});
check('only the bounded counters and local reason reach either log', () => {
  const p=page(), socket=p.sockets[0]; socket.admit();
  p.window.thornswoodNet.typed('private message');
  socket.say({t:'chat',profileId:12345678,name:'PrivateName',text:'inbound text'});
  socket.onclose({code:1000,reason:'private detail',wasClean:true});
  const summary=p.logs.find(l=>l.startsWith('[chat] heartbeat '));
  assert.deepEqual(p.reports,[['thornswood-front',summary]]);
  assert(!/private|Tester|initial|example\.invalid|12345678|inbound/i.test(summary));
  assert.equal(JSON.parse(summary.slice(17)).reason,'close');
});
check('a late old close cannot mark the replacement disconnected or stop its heartbeats', () => {
  const p=page(), old=p.sockets[0]; old.admit();
  p.window.thornswoodNet.setName('Renamed');
  p.window.thornswoodNet.setToken('replacement');
  assert.equal(p.sockets.length,2);
  const replacement=p.sockets[1]; replacement.admit();
  if(old.onopen)old.onopen({});
  if(old.onerror)old.onerror({});
  old.say({t:'chat',text:'retired socket must not speak',name:'old',profileId:8});
  assert.equal(replacement.readyState,1);
  assert(!p.lines.some(x=>x.includes('retired socket must not speak')));
  old.finishClose();
  assert.equal(p.logs.filter(l=>l.startsWith('[chat] heartbeat ')).length,1);
  assert.equal(JSON.parse(p.logs.find(l=>l.startsWith('[chat] heartbeat ')).slice(17)).reason,'rename');
  assert(!p.lines.some(x=>x.includes('Chat lost its connection')));
  p.advance(26000);
  assert(replacement.sent.some(x=>x.t==='ping'));
});
check('an unsolicited token while connected is not saved until it has expired for a later reconnect', () => {
  const p=page(), first=p.sockets[0]; first.admit();
  p.window.thornswoodNet.setToken('unused-old-response');
  for(let i=0;i<8;i++){p.advance(25000);first.say({t:'pong'});}
  first.finishClose(); p.advance(3000);
  assert.equal(p.sockets.length,1);
  assert(p.asks.includes('token? 7'));
  p.window.thornswoodNet.setToken('fresh-response');
  assert.equal(p.sockets[1].token,'fresh-response');
});
check('changing character survives the old close without losing the new profile connection', () => {
  const p=page(), old=p.sockets[0]; old.admit();
  assert.equal(p.window.thornswoodNet.rejoinAs(8,''),true);
  p.window.thornswoodNet.setToken('profile-8-response');
  const next=p.sockets[1]; next.admit(); old.finishClose();
  assert.equal(next.sent.find(m=>m.t==='join').profileId,8);
  p.advance(26000);
  assert.equal(next.readyState,1);
  assert(next.sent.some(m=>m.t==='ping'));
  assert(!p.lines.some(x=>x.includes('Chat lost its connection')));
});
check('the front waits for the file response to the current ask instead of handing over an unseen old token', () => {
  const start=front.indexOf('  const TOKEN_FILES =');
  const readerStart=front.indexOf('  function backgroundReader(paths) {');
  const readerEnd=front.indexOf('\n  }\n',readerStart);
  const end=front.indexOf('  // Whose session this is.',start);
  const tickStart=front.indexOf('    if (tokenWant && now - tokenAt > 1000)');
  const tickEnd=front.indexOf('\n  }));',tickStart);
  assert(start>=0&&end>start&&tickStart>=0&&tickEnd>tickStart&&readerStart>=0&&readerEnd>readerStart);
  let file='v2.7.100.old-response.mac'; const delivered=[], asks=[];
  const window={thornswoodNet:{setToken:t=>delivered.push(t)}};
  // The watch reads in the background (#4765, #8344): the engine's
  // sp.readFileInBackground answers on a later tick.
  const queued=[];
  const fakeFs={writeFileSync:(f,v)=>asks.push([f,v])};
  const sp={readFileInBackground:(f,cb)=>{const t=file;queued.push(()=>cb(t));}};
  const context={readText:()=>file,require:()=>fakeFs,sp,Date:{now:()=>1000000},log:()=>{},window,Error};
  context.T={js:code=>vm.runInContext(code,context)};
  vm.createContext(context);
  vm.runInContext(front.slice(readerStart,readerEnd+4)+front.slice(start,end)+'\nlet lastToken="already-used";let tokenAt=0;const tokenRead=backgroundReader(TOKEN_FILES);\nfunction frame(now){'+front.slice(tickStart,tickEnd)+'}\nthis.ask=askToken;this.frame=frame;',context);
  // One second's tick: the update that starts the read, then the updates it takes to land.
  context.tick=now=>{context.frame(now);for(let i=0;i<4&&queued.length;i++){queued.splice(0).forEach(cb=>cb());context.frame(now);}};
  context.ask(7); context.tick(1001001);
  assert.equal(delivered.length,0);
  file='v2.7.1000001.fresh-response.mac';
  context.ask(7); // A retry after the response arrived must not reset its baseline.
  context.tick(1002002);
  assert.deepEqual(delivered,[file]);
  assert.equal(asks.length,4); // Both existing file-channel folders receive each ask.
  context.ask(7); // A profile-7 request remains outstanding when the choice changes.
  file='v2.8.100.old-profile-8-response.mac';
  context.ask(8); context.tick(1003003);
  assert.equal(delivered.length,1);
  file='v2.8.1000002.other-profile.mac'; context.tick(1004004);
  assert.deepEqual(delivered.slice(1),[file]);
});
console.log(passed+' passed, '+failed+' failed');
process.exitCode=failed?1:0;
