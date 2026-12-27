// tests/fixtures/engine-storage.js
//
// sp.storage as the game has it, for a harness that runs plugin code over a
// pretend game.
//
// The engine's storage is not a plain object. A key nobody has set answers
// with a function that throws when it is called, so it reads as true (the
// fork's skyrim-platform/src/platform_se/skyrim_platform/assets/
// storageProxy.js, #3333). The voice plugin asked whether staff were watching
// somebody with !!sp.storage.thornswoodObservationActive, its harness ran it
// over a plain object with the flag already false, and every game took V, B
// and O for the keys of somebody watching (#10236).
//
//   const engineStorage = require('./fixtures/engine-storage');
//   const sp = { storage: engineStorage() };            // nothing set yet
//   const sp = { storage: engineStorage({ view: v }) }; // these keys set

module.exports = function engineStorage(set) {
  return new Proxy(Object.assign({}, set), {
    get(target, prop) {
      if (prop in target) { return target[prop]; }
      if (prop === 'then' || prop === 'toJSON' || typeof prop === 'symbol') { return undefined; }
      return () => { throw new Error('Property "' + String(prop) + '" is not defined in storage'); };
    },
    set(target, prop, value) { target[prop] = value; return true; }
  });
};
