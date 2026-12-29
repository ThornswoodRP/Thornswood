'use strict';
/*
  CountWorldByPlugin.js (#9569)

  What a server's saved world holds from the plugins records/collection.json
  takes out ("dropped"), read before the servers stop loading them:

      node scripts/ops/CountWorldByPlugin.js <changeForms folder> <collection.json>

  Survey before any item exchanges, assuming all listed plugins leave
  and enter forgetPlugins. Test-WorldByPlugin.js checks the actual orders,
  start point and private registers. This report cannot decide startup.

  Follow StableIds::DecodePlace. Count a whole form once under the first
  reason to skip it: FORM (its own record), BASE (its base or first missing
  template), then PLACED (a nonplayer's cell). HELD lists everything in
  such forms. For the rest, PERSON counts characters who move or need a new
  respawn, and CARRIED counts the item bases they or other kept forms lose.

  Reads the folder and the record only, and writes nothing. It prints form
  descriptors, counts and profile ids, never a character's name. Exit 0 when
  it read the world, 1 when it could not.
*/
const fs = require('node:fs');
const path = require('node:path');

const DESC = /^([0-9a-f]{1,8}):(.+\.(?:esm|esp|esl))$/i;

const readJson = file => JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));

function pluginOf(desc) {
  const m = DESC.exec(String(desc || ''));
  return m ? m[2] : null;
}

function entriesOf(inv) {
  return inv && Array.isArray(inv.entries) ? inv.entries : [];
}

// A worn stack can appear in both stores. Sum each store separately
// before taking the larger count for a base, including repeated stacks.
function quantities(inv) {
  const totals = new Map();
  for (const e of entriesOf(inv)) {
    totals.set(e.baseId, (totals.get(e.baseId) || 0) + (Number(e.count) || 0));
  }
  return totals;
}

function heldOf(doc) {
  const have = quantities(doc.inv);
  for (const [base, worn] of quantities(doc.equipmentDump && doc.equipmentDump.inv)) {
    have.set(base, Math.max(worn, have.get(base) || 0));
  }
  return Array.from(have, ([base, count]) => ({ base, count }));
}

function contents(entries) {
  return { kinds: entries.length, items: entries.reduce((sum, e) => sum + e.count, 0), entries };
}

// forms: [{ name, doc }]; dropped: plugin names. Pure, for the harness.
function count(forms, dropped) {
  const going = new Map(dropped.map(n => [String(n).toLowerCase(), String(n)]));
  const goingOf = desc => {
    const p = pluginOf(desc);
    return p && going.has(p.toLowerCase()) ? going.get(p.toLowerCase()) : null;
  };
  const out = { forms: 0, deleted: 0, skipped: 0, resets: 0, byPlugin: new Map(), people: [], held: [], carried: [] };
  const tally = (plugin, kind) => {
    if (!out.byPlugin.has(plugin)) out.byPlugin.set(plugin, { FORM: 0, BASE: 0, PLACED: 0, PERSON: 0, HELD: 0, CARRIED: 0 });
    out.byPlugin.get(plugin)[kind]++;
  };

  for (const { doc } of forms) {
    if (!doc || typeof doc.formDesc !== 'string' || !doc.formDesc) throw new Error('Invalid form');
    out.forms++;
    if (doc.isDeleted) { out.deleted++; continue; }
    const desc = doc.formDesc;
    const person = typeof doc.profileId === 'number' && doc.profileId >= 0;
    const own = goingOf(desc);
    const base = goingOf(doc.baseDesc) ||
      (Array.isArray(doc.templateChain) && doc.templateChain.map(goingOf).find(Boolean));
    const cell = goingOf(doc.worldOrCellDesc);
    const spawn = goingOf(doc.spawnPoint_cellOrWorldDesc);
    const skipped = own || base || (!person && cell);
    const all = heldOf(doc);
    if (skipped) {
      out.skipped++;
      tally(skipped, own ? 'FORM' : base ? 'BASE' : 'PLACED');
      if (all.length) {
        tally(skipped, 'HELD');
        out.held.push({
          form: desc,
          base: doc.baseDesc || null,
          cell: doc.worldOrCellDesc || null,
          owner: doc.owner !== undefined ? doc.owner : null,
          fields: doc.dynamicFields && typeof doc.dynamicFields === 'object' ? Object.keys(doc.dynamicFields) : [],
          ...contents(all),
        });
      }
      continue;
    }

    if (person && (cell || spawn)) {
      tally(cell || spawn, 'PERSON');
      out.people.push({ profileId: doc.profileId, form: desc, standsIn: cell ? doc.worldOrCellDesc : null,
        respawnsIn: spawn ? doc.spawnPoint_cellOrWorldDesc : null });
    } else if (!person && spawn) {
      out.resets++;
    }

    const carried = new Map();
    for (const entry of all) {
      const plugin = goingOf(entry.base);
      if (!plugin) continue;
      if (!carried.has(plugin)) carried.set(plugin, []);
      carried.get(plugin).push(entry);
      tally(plugin, 'CARRIED');
    }
    for (const [plugin, entries] of carried) {
      out.carried.push({ form: desc, profileId: person ? doc.profileId : null, plugin, ...contents(entries) });
    }
  }
  return out;
}

function readForms(dir) {
  const forms = [];
  const walk = d => {
    for (const ent of fs.readdirSync(d, { withFileTypes: true })) {
      if (ent.name.startsWith('_discarded')) continue;
      const full = path.join(d, ent.name);
      if (ent.isDirectory()) { walk(full); continue; }
      if (!ent.name.toLowerCase().endsWith('.json')) continue;
      forms.push({ name: ent.name, doc: readJson(full) });
    }
  };
  walk(dir);
  return forms;
}

function print(r, dropped, say) {
  say('WORLD ' + r.forms + ' forms read, ' + r.deleted + ' marked deleted (excluded here)');
  say('DROPPED ' + dropped.length + ' plugins the collection record takes out');
  say('Before item exchanges, assuming the server forgets every listed plugin');
  const rows = [...r.byPlugin.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  for (const [p, t] of rows) {
    say('PLUGIN ' + p + ': FORM ' + t.FORM + ', BASE ' + t.BASE + ', PLACED ' + t.PLACED + ', PERSON ' + t.PERSON + ', HELD ' + t.HELD + ', CARRIED ' + t.CARRIED);
  }
  for (const x of r.people) {
    say('PERSON profile ' + x.profileId + ' form ' + x.form + (x.standsIn ? ' stands in ' + x.standsIn : '') + (x.respawnsIn ? ' respawns in ' + x.respawnsIn : ''));
  }
  for (const x of r.held) {
    say('HELD ' + x.form + ' (base ' + x.base + ', in ' + x.cell + ', owner ' + (x.owner === null ? 'none saved' : x.owner) +
        (x.fields.length ? ', gamemode fields ' + x.fields.join(' ') : '') + '): ' +
        x.kinds + ' kinds, ' + x.items + ' items: ' + x.entries.map(e => e.count + ' x ' + e.base).join(', '));
  }
  for (const x of r.carried) {
    say('CARRIED ' + x.form + (x.profileId !== null ? ' (profile ' + x.profileId + ')' : '') + ': ' + x.kinds + ' kinds, ' + x.items + ' items from ' + x.plugin + ': ' + x.entries.map(e => e.count + ' x ' + e.base).join(', '));
  }
  say('SKIPPED WHOLE: ' + r.skipped + ' forms, ' + r.held.length + ' holding items');
  say('PEOPLE: ' + r.people.length + ' affected, ' + r.people.filter(x => x.standsIn).length +
      ' moved, ' + r.people.filter(x => x.respawnsIn).length + ' needing a server start point');
  say('NONPLAYER RESPAWNS RESET IN PLACE: ' + r.resets);
}

if (require.main === module) {
  try {
    const [dir, record] = process.argv.slice(2);
    if (!dir || !record) throw new Error('Missing inputs');
    const rec = readJson(record);
    if (!Array.isArray(rec?.dropped)) throw new Error('Missing plugin list');
    const dropped = rec.dropped.map(d => d?.name);
    if (!dropped.every(name => typeof name === 'string' && /^[^/\\:\r\n]+\.(esm|esp|esl)$/i.test(name))) {
      throw new Error('Invalid plugin list');
    }
    print(count(readForms(dir), dropped), dropped, s => console.log(s));
  } catch {
    // A JSON error can quote private save contents. Never print it.
    console.log('STOP check the changeForms folder and the collection record with its dropped list');
    process.exitCode = 1;
  }
}

module.exports = { count, readForms, print, pluginOf };
