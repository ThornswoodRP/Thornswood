'use strict';
/*
  test-4874-ws-frames.js

      node tests/test-4874-ws-frames.js

  #4874. scripts/vps/bridge/ws.js's header said it carries "binary frames
  only, plus close, ping and pong", while Carry, further down the same file,
  rests on an "ack <n>" text frame that bridge.js and connect.js both send
  and read. Someone trusting the header could drop text frames and break the
  session carry. The header now names text frames and what they carry.

    A  the header names text frames, the "ack <n>" they carry, and the rest;
    B  ws.js decodes text frames, and both ends send and read "ack <n>" in one;
    C  the check sees the old line.

  Read only.
*/
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8').replace(/\r\n/g, '\n');

let pass = 0, fail = 0;
function yes(what, ok, why) {
  if (ok) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what + (why ? '\n      ' + why : '')); }
}

const ws = read('scripts/vps/bridge/ws.js');
const header = (/^'use strict';\n\/\*([\s\S]*?)\*\//.exec(ws) || ['', ''])[1].replace(/\s+/g, ' ');
const OLD = /binary frames only/i;
yes('A  the header no longer says binary frames only', header.length > 0 && !OLD.test(header));
yes('A  it names binary frames for the ssh bytes and text frames for Carry\'s "ack <n>"',
  /binary frames for the ssh bytes, text frames for Carry's "ack <n>"/.test(header));
yes('A  and close, ping and pong', /close, ping and pong/.test(header));

yes('B  ws.js reads text frames', /\[OP\.CONT, OP\.TEXT, OP\.BINARY/.test(ws));
for (const end of ['bridge.js', 'connect.js']) {
  const src = read('scripts/vps/bridge/' + end);
  yes('B  ' + end + ' sends "ack <n>" in a text frame and reads one back',
    /encode\(OP\.TEXT, Buffer\.from\('ack ' \+ carry\.got\)/.test(src) && /m\.op === OP\.TEXT/.test(src) && /\^ack \(\\d/.test(src));
}

yes('C  the check sees the old line', OLD.test('RFC 6455, binary frames only, plus close, ping and pong.'));

console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
