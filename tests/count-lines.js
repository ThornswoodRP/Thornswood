'use strict';
/*
  THE COUNT A HARNESS ENDS ON (#10531, tests\README.md), for a harness whose
  checks are printed by more than one file: the fixtures and other harnesses
  it requires print PASS lines of their own. Require it first; it counts each
  PASS and FAIL line printed with console.log from then on, and end(), called
  as the harness's last line, prints `N passed, M failed`. A harness that
  stops before its last line never calls end(), so it prints no count and the
  gate fails it.
*/
const print = console.log;
let passed = 0, failed = 0;
console.log = function (...parts) {
  const line = parts.map(String).join(' ');
  if (/^\s*PASS\b/.test(line)) passed++;
  else if (/^\s*FAIL\b/.test(line)) failed++;
  return print.apply(console, parts);
};
module.exports = { end() { print(passed + ' passed, ' + failed + ' failed'); } };
