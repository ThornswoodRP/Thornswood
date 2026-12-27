/*
  loop-gaps.js: says each time this process's event loop was held (#8313).

      require('../../tests/loop-gaps').watch((gap) => ...)

  A 20 ms tick that comes in 100 ms or more late means the loop was held for
  that long. gap is { ms, at, cpuMs }: how late the tick was, when it came
  (ISO time), and how much CPU this process used in that time. CPU close to
  ms says the process was busy itself; CPU near zero says it was not run at
  all (the machine gave the CPU to something else). The timer is unref'd,
  so it never keeps a process alive.
*/
'use strict';

const TICK_MS = 20;
const HELD_MS = 100;

function watch(said) {
  let last = Date.now();
  let cpu = process.cpuUsage();
  const t = setInterval(() => {
    const now = Date.now();
    const late = now - last - TICK_MS;
    const used = process.cpuUsage(cpu);
    if (late >= HELD_MS) {
      said({ ms: late, at: new Date(now).toISOString(), cpuMs: Math.round((used.user + used.system) / 1000) });
    }
    last = now;
    cpu = process.cpuUsage();
  }, TICK_MS);
  if (t.unref) t.unref();
  return t;
}

module.exports = { watch, TICK_MS, HELD_MS };
