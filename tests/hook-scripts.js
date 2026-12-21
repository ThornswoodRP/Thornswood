'use strict';
/*
  The engine's hooks (sp.hooks.sendAnimationEvent) as the harnesses meet
  them, since #9057.

  The fork runs a hook script (source text that defines enter and/or leave)
  on the game thread, in a small engine of its own: it sees its ctx,
  hooksStorage and its own variables, nothing of the plugin. A handler (an
  object with enter and/or leave) is told afterwards, with the name the game
  got, and cannot change the event. This file does the same over node's vm,
  so a harness runs the plugin's real script text the way the game does:

    const H = require('<repo>/tests/hook-scripts.js');
    const hook = H.newHook({ Date: fakeDate });   // the script's globals
    sp.hooks = { sendAnimationEvent: hook.target };
    sp.hooksStorage = hook.storage;
    hook.send(0x14, 'staggerStart', true);        // the name the game got

  Handlers are told at once here; in the game they are told on the next
  frame. hook.adds lists every add (what, first, last, pattern).
*/
const vm = require('vm');

/* sp.hooksStorage: booleans, numbers and strings, as the fork's HooksStorage
   keeps them (set undefined erases; add and take count; append and pop hand
   lines over). */
function newHooksStorage() {
  const data = new Map();
  const plain = (v) => v === undefined || typeof v === 'boolean' || typeof v === 'number' || typeof v === 'string';
  return {
    data: data,
    get(key) { return data.get(String(key)); },
    set(key, value) {
      if (!plain(value)) { throw new TypeError('hooksStorage takes booleans, numbers and strings'); }
      if (value === undefined) { data.delete(String(key)); } else { data.set(String(key), value); }
    },
    has(key) { return data.has(String(key)); },
    erase(key) { data.delete(String(key)); },
    add(key, delta) {
      const was = data.get(String(key));
      const n = (typeof was === 'number' ? was : 0) + (delta === undefined ? 1 : Number(delta));
      if (n <= 0) { data.delete(String(key)); } else { data.set(String(key), n); }
      return n;
    },
    take(key) {
      const was = data.get(String(key));
      if (was === true) { data.delete(String(key)); return true; }
      if (typeof was === 'number' && was > 0) {
        if (was - 1 <= 0) { data.delete(String(key)); } else { data.set(String(key), was - 1); }
        return true;
      }
      return false;
    },
    append(key, text) {
      const was = data.get(String(key));
      data.set(String(key), (typeof was === 'string' ? was : '') + String(text));
    },
    pop(key) {
      const was = data.get(String(key));
      data.delete(String(key));
      return was;
    }
  };
}

/* The fork's wrapping (QuickJSHookEngine::Compile), so a script that would
   not compile there does not compile here. */
function compileHookScript(source, storage, globals) {
  if (typeof source !== 'string') { throw new TypeError('a hook script is source text'); }
  const context = vm.createContext(Object.assign({ hooksStorage: storage }, globals || {}));
  const fns = vm.runInContext('(function () {\n' + source +
    "\n;return [typeof enter === 'function' ? enter : undefined, typeof leave === 'function' ? leave : undefined];\n})()",
  context);
  if (!fns[0] && !fns[1]) { throw new Error('a hook script defines neither enter nor leave'); }
  return { enter: fns[0], leave: fns[1] };
}

function matches(entry, selfId, name) {
  if (typeof entry.first === 'number' && selfId < entry.first) { return false; }
  if (typeof entry.last === 'number' && selfId > entry.last) { return false; }
  const p = entry.pattern;
  if (typeof p !== 'string') { return true; }
  if (p.endsWith('*')) { return name.startsWith(p.slice(0, -1)); }
  if (p.startsWith('*')) { return name.endsWith(p.slice(1)); }
  return name === p;
}

function newHook(globals) {
  const storage = newHooksStorage();
  const adds = [];
  const entries = new Map();
  let nextId = 0;
  const errors = [];
  const now = () => (globals && globals.Date ? globals.Date.now() : Date.now());

  const target = {
    add(what, first, last, pattern) {
      const id = ++nextId;
      adds.push({ what: what, first: first, last: last, pattern: pattern, id: id });
      if (typeof what === 'string') {
        entries.set(id, { script: compileHookScript(what, storage, globals), first, last, pattern });
      } else if (what && typeof what === 'object') {
        entries.set(id, { handler: what, first, last, pattern });
      } else {
        throw new TypeError('add takes a hook script or a handler');
      }
      return id;
    },
    remove(id) { entries.delete(id); }
  };

  /* One event, as the game sends it: every script in the order added, each
     matched against the name as the ones before left it, then every leave,
     then the handlers with the name the game got. Returns that name.
     succeeded may be a function of that name: whether the graph took it. */
  function send(selfId, name, succeeded) {
    const original = String(name || '');
    let current = original;
    const ran = [];
    if (current) {
      for (const [, e] of entries) {
        if (!e.script || !matches(e, selfId, current)) { continue; }
        const ctx = { selfId: selfId, animEventName: current, storage: new Map() };
        try {
          if (e.script.enter) { e.script.enter(ctx); }
          current = String(ctx.animEventName);
        } catch (err) { errors.push(err); }
        if (e.script.leave) { ran.push({ e: e, ctx: ctx }); }
      }
    }
    const took = typeof succeeded === 'function' ? !!succeeded(current) : !!succeeded;
    for (const r of ran) {
      r.ctx.animEventName = current;
      r.ctx.animationSucceeded = took;
      try { r.e.script.leave(r.ctx); } catch (err) { errors.push(err); }
    }
    if (original) {
      const time = now();
      for (const [, e] of entries) {
        if (!e.handler || !matches(e, selfId, current)) { continue; }
        const ctx = { selfId: selfId, animEventName: current, originalEventName: original, time: time, storage: new Map() };
        if (e.handler.enter) { e.handler.enter(ctx); }
        ctx.animationSucceeded = took;
        if (e.handler.leave) { e.handler.leave(ctx); }
      }
    }
    return current;
  }

  return { target: target, storage: storage, send: send, adds: adds, errors: errors };
}

module.exports = { newHook, newHooksStorage, compileHookScript };
