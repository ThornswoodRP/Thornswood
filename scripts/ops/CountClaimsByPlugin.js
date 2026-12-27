'use strict';
// #9757: how many claims each plugin's buildings, farm cells and storage hold,
// and which of them sit on a plugin the collection record takes out. Reads
// only: the server's own door table (gamemode-tables, #5191), its claim
// registers (private/property.json and farm-claims.json) and the record.
// Prints counts and building names, never who holds a claim.
const fs = require('node:fs');
const path = require('node:path');

const readJson = file => JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));

// A form's plugin: the part after its colon ('1522f:Skyrim.esm'). A key with
// no form in it ('gate:whiterun-main') has none.
function pluginOf(key) {
  const s = String(key);
  const i = s.indexOf(':');
  if (i < 1) return null;
  const head = s.slice(0, i);
  if (!/^[0-9a-f]{1,8}$/i.test(head)) return null;
  return s.slice(i + 1);
}

function readRegister(file) {
  try {
    const doc = readJson(file);
    return doc && typeof doc === 'object' ? doc : {};
  } catch (err) {
    if (err.code === 'ENOENT') return {};
    throw new Error('The register ' + path.basename(file) + ' could not be read.');
  }
}

function count(input) {
  const { byDoor, names, property, farm, dropped } = input;
  const going = new Map(dropped.map(name => [String(name).toLowerCase(), String(name)]));
  const isGoing = p => p !== null && going.has(p.toLowerCase());

  // Every plugin a building's doors come from.
  const doorPlugins = new Map();
  for (const [door, building] of Object.entries(byDoor)) {
    if (!doorPlugins.has(building)) doorPlugins.set(building, new Set());
    const p = pluginOf(door);
    if (p) doorPlugins.get(building).add(p);
  }

  const tally = () => new Map();
  const add = (map, key) => map.set(key, (map.get(key) || 0) + 1);
  const buildings = tally(), farms = tally(), storage = tally();
  const onGoing = [];
  const claims = property.claims && typeof property.claims === 'object' ? property.claims : {};
  for (const building of Object.keys(claims)) {
    const p = pluginOf(building) || '(no plugin)';
    add(buildings, p);
    const doors = [...(doorPlugins.get(building) || [])];
    const keyGoing = isGoing(pluginOf(building));
    const doorsGoing = doors.filter(isGoing);
    const known = doorPlugins.has(building);
    if (keyGoing || doorsGoing.length) {
      onGoing.push({
        building,
        name: Object.prototype.hasOwnProperty.call(names, building) ? String(names[building]) : building,
        plugin: p,
        // A building keeps a way in while one of its doors is from a plugin that stays.
        losesEveryDoor: known && doors.length > 0 && doorsGoing.length === doors.length,
        knownDoor: known
      });
    }
  }
  const farmGoing = [];
  const farmClaims = farm.claims && typeof farm.claims === 'object' ? farm.claims : {};
  for (const c of Object.values(farmClaims)) {
    const p = pluginOf(c && c.cell) || '(no plugin)';
    add(farms, p);
    if (isGoing(pluginOf(c && c.cell))) farmGoing.push(String(c.cell));
  }
  const storageGoing = [];
  const storageClaims = property.storage && typeof property.storage === 'object' ? property.storage : {};
  for (const key of Object.keys(storageClaims)) {
    const p = pluginOf(key) || '(no plugin)';
    add(storage, p);
    if (isGoing(pluginOf(key))) storageGoing.push(key);
  }
  const sorted = map => [...map.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  return {
    buildings: sorted(buildings), farms: sorted(farms), storage: sorted(storage),
    onGoing: onGoing.sort((a, b) => a.plugin.localeCompare(b.plugin) || a.name.localeCompare(b.name)),
    farmGoing: farmGoing.sort(), storageGoing: storageGoing.sort(),
    claimCount: Object.keys(claims).length
  };
}

function report(server, result, dropped) {
  const out = [];
  out.push('Claims on ' + server + ' by the plugin each comes from (#9757).');
  out.push('');
  out.push('Buildings claimed: ' + result.claimCount);
  for (const [p, n] of result.buildings) out.push('  ' + String(n).padStart(4) + '  ' + p);
  out.push('Farm plots claimed: ' + result.farms.reduce((s, [, n]) => s + n, 0));
  for (const [p, n] of result.farms) out.push('  ' + String(n).padStart(4) + '  ' + p);
  out.push('Storage claimed: ' + result.storage.reduce((s, [, n]) => s + n, 0));
  for (const [p, n] of result.storage) out.push('  ' + String(n).padStart(4) + '  ' + p);
  out.push('');
  out.push('The record takes out ' + dropped.length + ' plugin(s). Claims on them:');
  if (!result.onGoing.length && !result.farmGoing.length && !result.storageGoing.length) {
    out.push('  none');
  }
  for (const b of result.onGoing) {
    const how = !b.knownDoor ? 'no door of it is in this server\'s door table'
      : b.losesEveryDoor ? 'loses every door' : 'keeps a door from a plugin that stays';
    out.push('  building ' + b.building + ' (' + b.name + '), ' + how);
  }
  for (const cell of result.farmGoing) out.push('  farm plot in cell ' + cell);
  for (const key of result.storageGoing) out.push('  storage ' + key);
  out.push('');
  out.push('Total on plugins the record takes out: ' + result.onGoing.length + ' building(s) (' +
    result.onGoing.filter(b => b.losesEveryDoor).length + ' lose every door), ' +
    result.farmGoing.length + ' farm plot(s), ' + result.storageGoing.length + ' storage claim(s).');
  return out.join('\n');
}

function run(root, record, server) {
  const settings = readJson(path.join(root, 'server-settings.json'));
  const priv = path.resolve(root, String(settings.privDir || 'private'));
  const tables = path.join(root, 'gamemode-tables');
  const byDoor = readJson(path.join(tables, 'BUILDING_BY_DOOR.json'));
  const names = readJson(path.join(tables, 'BUILDING_NAME.json'));
  const rec = readJson(record);
  if (!Array.isArray(rec.dropped)) throw new Error('The collection record has no dropped list.');
  const dropped = rec.dropped.map(d => String(d.name));
  const result = count({
    byDoor, names, dropped,
    property: readRegister(path.join(priv, 'property.json')),
    farm: readRegister(path.join(priv, 'farm-claims.json'))
  });
  return report(server, result, dropped);
}

if (require.main === module) {
  const [root, record, server] = process.argv.slice(2);
  try {
    if (!root || !record || !/^(dev|main)$/.test(server || '')) throw new Error('Usage: CountClaimsByPlugin.js <server folder> <record> <dev|main>');
    console.log(run(root, record, server));
  } catch (err) {
    console.error(err.message);
    process.exitCode = 1;
  }
}

module.exports = { pluginOf, count, report, run };
