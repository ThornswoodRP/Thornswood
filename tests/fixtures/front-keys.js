'use strict';
/*
  The pieces of thornswood-front.js that say what a key is, lifted for a
  harness that runs some of the plugin on its own:

    table     every key on Settings with its default, its words and where it is
              heard (SETTINGS_KEYS to ONE_KEY_ONLY)
    read      iniNumber, which reads one out of Thornswood.ini
    name      keyName, which names one
    second    a second key beside the first (otherKeysOf and mainKey); wants ini and T
    keys()    the table as an object
*/
module.exports = function (front) {
  function cut(first, last, past) {
    const a = front.indexOf(first), b = a < 0 ? -1 : front.indexOf(last, a + first.length);
    if (a < 0 || b < 0) { throw new Error('thornswood-front.js has no ' + first.trim()); }
    return front.slice(a, b + (past ? last.length : 0));
  }
  const table = cut('  const SETTINGS_KEYS = {', '\n  let ini = ') + '\n';
  return {
    table: table,
    read: cut('  function iniNumber(text, key, fallback) {', '\n  }\n', true),
    name: cut('  function keyName(code) {', '\n  }\n', true),
    second: cut('  let otherKeys = ', '\n  T.mainKey = mainKey;\n', true),
    keys: function () { return new Function(table + 'return SETTINGS_KEYS;')(); }
  };
};
