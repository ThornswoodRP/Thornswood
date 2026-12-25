'use strict';
/*
  CountWorldByPlugin.js (#9569)

  What a server's saved world holds from the plugins records/collection.json
  takes out ("dropped"), read before the servers stop loading them:

      node scripts/ops/CountWorldByPlugin.js <changeForms folder> <collection.json>

  The engine drops what a kept form holds from a forgotten plugin (an item, a
  spell, a head part, an effect, an owner: StableIds.Decode in the fork), but a
  form whose own record is one of theirs is a different thing: its formDesc or
  baseDesc, the cell or world it stands in, its spawn point or its template
  chain names the plugin, and the engine turns those into ids when it loads the
  world. So this counts, by plugin:

    FORM     a form whose own record (formDesc) is the plugin's
    BASE     a form made by the server (ff...) whose base is the plugin's
    PLACED   a form standing in a cell or world of the plugin's, characters
             apart
    PERSON   a character (profileId 0 or more) standing in, or respawning to,
             a cell or world of the plugin's
    HELD     a form of the plugin's (FORM) that holds something in its
             inventory: what and how much, and the owner the save names
    CARRIED  items of the plugin's inside a form that stays, which the engine
             drops with a note: what and how much

  An item worn is in both the inventory and the equipment of a form, and is
  counted once.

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

// What a form holds. The worn items (equipmentDump) are also in its inventory,
// so an item worn is counted once: an equipment entry adds only what the
// inventory does not already hold of that base.
function heldOf(doc) {
  const inv = entriesOf(doc.inv);
  const have = new Map();
  for (const e of inv) have.set(String(e.baseId), (have.get(String(e.baseId)) || 0) + (Number(e.count) || 0));
  const out = [...inv];
  for (const e of entriesOf(doc.equipmentDump && doc.equipmentDump.inv)) {
    const left = (Number(e.count) || 0) - (have.get(String(e.baseId)) || 0);
    if (left > 0) { out.push({ baseId: e.baseId, count: left }); have.set(String(e.baseId), (have.get(String(e.baseId)) || 0) + left); }
  }
  return out;
}

// forms: [{ name, doc }]; dropped: plugin names. Pure, for the harness.
function count(forms, dropped) {
  const going = new Map(dropped.map(n => [String(n).toLowerCase(), String(n)]));
  const goingOf = desc => {
    const p = pluginOf(desc);
    return p && going.has(p.toLowerCase()) ? going.get(p.toLowerCase()) : null;
  };
  const out = { forms: 0, deleted: 0, byPlugin: new Map(), people: [], held: [], carried: [] };
  const tally = (plugin, kind) => {
    if (!out.byPlugin.has(plugin)) out.byPlugin.set(plugin, { FORM: 0, BASE: 0, PLACED: 0, PERSON: 0, HELD: 0, CARRIED: 0 });
    out.byPlugin.get(plugin)[kind]++;
  };

  for (const { doc } of forms) {
    if (!doc || typeof doc !== 'object') continue;
    out.forms++;
    if (doc.isDeleted) { out.deleted++; continue; }
    const desc = String(doc.formDesc || '');
    const person = typeof doc.profileId === 'number' && doc.profileId >= 0;
    const own = goingOf(desc);
    const ff = desc !== '' && !DESC.test(desc);
    if (own) tally(own, 'FORM');
    const base = goingOf(doc.baseDesc);
    if (base && !own && (ff || !desc)) tally(base, 'BASE');
    const cell = goingOf(doc.worldOrCellDesc);
    const spawn = goingOf(doc.spawnPoint_cellOrWorldDesc);
    const chain = (Array.isArray(doc.templateChain) ? doc.templateChain : []).map(goingOf).filter(Boolean);
    if (person) {
      if (cell || spawn) {
        tally(cell || spawn, 'PERSON');
        out.people.push({ profileId: doc.profileId, form: desc, standsIn: cell ? doc.worldOrCellDesc : null, respawnsIn: spawn ? doc.spawnPoint_cellOrWorldDesc : null });
      }
    } else if (cell && !own) {
      tally(cell, 'PLACED');
    }
    for (const p of chain) tally(p, 'BASE');

    const all = heldOf(doc);
    if (own && all.length) {
      tally(own, 'HELD');
      out.held.push({
        form: desc,
        base: doc.baseDesc || null,
        cell: doc.worldOrCellDesc || null,
        owner: doc.owner !== undefined ? doc.owner : null,
        fields: doc.dynamicFields && typeof doc.dynamicFields === 'object' ? Object.keys(doc.dynamicFields) : [],
        kinds: all.length,
        items: all.reduce((n, e) => n + (Number(e.count) || 0), 0),
        entries: all.map(e => ({ base: e.baseId, count: Number(e.count) || 0 })),
      });
    } else if (!own) {
      let n = 0, plugin = null;
      const entries = [];
      for (const e of all) {
        const p = goingOf(e.baseId);
        if (!p) continue;
        n += Number(e.count) || 0; plugin = p;
        entries.push({ base: e.baseId, count: Number(e.count) || 0 });
        tally(p, 'CARRIED');
      }
      if (entries.length) out.carried.push({ form: desc, profileId: person ? doc.profileId : null, kinds: entries.length, items: n, plugin, entries });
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
  say('WORLD ' + r.forms + ' forms read, ' + r.deleted + ' marked deleted (the engine skips those)');
  say('DROPPED ' + dropped.length + ' plugins the collection record takes out');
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
  const stops = rows.reduce((n, [, t]) => n + t.FORM + t.BASE + t.PLACED + t.PERSON, 0);
  say(stops ? 'FORMS THE ENGINE WOULD REFUSE AT START: ' + stops : 'FORMS THE ENGINE WOULD REFUSE AT START: 0');
}

if (require.main === module) {
  try {
    const [dir, record] = process.argv.slice(2);
    if (!dir || !record) throw new Error('usage: CountWorldByPlugin.js <changeForms folder> <collection.json>');
    const rec = readJson(record);
    const dropped = (Array.isArray(rec.dropped) ? rec.dropped : []).map(d => String(d.name)).filter(Boolean);
    print(count(readForms(dir), dropped), dropped, s => console.log(s));
  } catch (err) {
    console.log('STOP ' + err.message);
    process.exitCode = 1;
  }
}

module.exports = { count, readForms, print, pluginOf };
