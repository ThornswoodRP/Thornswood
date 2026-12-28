// CraftBalance.js
//
// The crafting comparison of #4558: each crafted good set beside the race
// crafts, the Free Skyrim Trading Company's goods, and the faction and quest
// items of its kind, by what each takes to make or get and by its stats.
// Never by gold: Patrick decided on 22 Oct 2026 that balance is what a thing
// takes plus its stats (#3135, #4558).
//
// Write-SystemLists.js calls it with the tables of the content build it is a
// step of and writes the page, docs/systems/lists/craft-balance.md, so the
// comparison is always the one of the build people play. The page says what
// the method is; docs/systems/crafting-balance.md is the hand-written page
// that says why and links here.
//
// WHAT AN ITEM IS. A row of game/data/item-sources.json whose record
// game/data/item-stats.json read: armour, a weapon or ammunition. Its kind is
// the body part its slots cover and its armour type for armour, since a
// light and a heavy cuirass are not the same thing, and the recipe family
// recipes.json gives a weapon or ammunition (Swords, Arrows and bolts). What it takes is its recipe: the rank of the half that
// makes it and how many things the recipe asks for. Its stat is the armour
// rating of armour and the damage of a weapon or ammunition.
//
// WHAT AN OUTLIER IS. A race, company or faction item, set against the
// crafted goods of its kind:
//   stronger  its stat is over every crafted good of its kind at its rank, or,
//             with none at its rank, over every one at a higher rank;
//   weaker    its stat is under every crafted good of its kind at its rank,
//             or, with none at its rank, under every one at a lower rank;
//   cheaper   it asks for under half what the crafted goods of its kind and
//             rank ask for, in the middle, and its stat is no lower than
//             theirs in the middle.
// Clothing has no rating, so only what it takes is weighed. An item of a kind
// nobody crafts is listed as such: it has nothing to be weighed against.
//
// AN OUTLIER IS CHANGED OR EXPLAINED. game/data/craft-balance.json, a source
// in git, holds why each outlier stands as it is, by item. An outlier with no
// line there is listed first on the page as not explained, and
// tests/test-4558-craft-balance.js fails on it over a content build, so a
// pull request that makes a new one is held until it is changed or explained.
// A line for an item that is no longer an outlier fails the same way, so the
// file never keeps a reason for something that is not there.
'use strict';

const RANKS = ['novice', 'advanced', 'expert', 'master'];
const SPECIAL = ['race', 'company', 'faction'];

function clean(s) {
  return String(s == null ? '' : s).replace(/\|/g, '/').replace(/\r?\n/g, ' ').trim();
}

// What a recipe takes: how many things it asks for, where a piece of armour,
// a weapon or ammunition that is itself made by a recipe (a helmet and a hood assembled into a coif)
// counts as what its own cheapest recipe asks for, not as one thing. Counted
// as one, an assembled piece looked like it took a quarter of what its peers
// take (Bosmer Engraved Coif: one helmet and one hood, 2 against 8).
function taker(recipes) {
  const byOut = {};
  Object.keys(recipes.recipes).forEach(function (k) {
    const row = recipes.recipes[k];
    if (!row || !row.out || row.book === 'cut') { return; }
    (byOut[row.out] = byOut[row.out] || []).push(row);
  });
  const memo = new Map();
  function takes(row, open) {
    if (memo.has(row)) { return memo.get(row); }
    open.add(row);
    const n = (row.inputItems || []).reduce(function (sum, it) {
      const count = it.count || 1;
      const good = ['ARMO', 'WEAP', 'AMMO'].indexOf(it.type) >= 0;
      const made = good ? (byOut[it.item] || []).filter(function (r) { return !open.has(r); }) : [];
      if (!made.length) { return sum + count; }
      const each = Math.min.apply(null, made.map(function (r) { return takes(r, open) / (r.makes || 1); }));
      return sum + count * each;
    }, 0);
    open.delete(row);
    if (!open.size) { memo.set(row, n); }
    return n;
  }
  return function (row) { return Math.round(takes(row, new Set()) * 100) / 100; };
}

function median(list) {
  const s = list.slice().sort(function (a, b) { return a - b; });
  if (!s.length) { return null; }
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

// One entry per item and way it is made: a race craft that the company also
// sells is one entry with both kinds.
function entriesOf(sources, stats, recipes) {
  const out = [];
  const takesOf = taker(recipes);
  Object.keys(sources.items).forEach(function (desc) {
    const item = sources.items[desc];
    const st = stats.items[desc];
    if (!st || ['ARMO', 'WEAP', 'AMMO'].indexOf(st.type) < 0) { return; }
    const byRecipe = {};
    (item.via || []).forEach(function (via) {
      if (!via.recipe || (via.kind !== 'crafted' && SPECIAL.indexOf(via.kind) < 0)) { return; }
      const row = recipes.recipes[via.recipe];
      if (!row || row.book === 'cut') { return; }
      const key = via.recipe;
      if (!byRecipe[key]) {
        byRecipe[key] = {
          desc: desc,
          name: clean(item.name || st.edid || desc),
          recipe: key,
          kinds: [],
          detail: [],
          rank: row.rank,
          maker: clean(row.owner && row.half ? row.owner + '/' + row.half : (row.owner || 'anybody')),
          family: clean(row.family || st.type),
          inputs: (row.inputItems || []).map(function (it) { return (it.count || 1) + ' ' + clean(it.name || it.item); }).join(', '),
          takes: takesOf(row),
          type: st.type,
          armourType: st.armourType || '',
          slots: st.slots || 0,
          stat: st.type === 'ARMO' ? st.rating : st.damage,
          weight: st.weight
        };
      }
      const e = byRecipe[key];
      if (e.kinds.indexOf(via.kind) < 0) { e.kinds.push(via.kind); }
      if (via.kind === 'race') { e.detail.push('race: ' + clean(via.race)); }
      if (via.kind === 'faction') { e.detail.push('roll: ' + clean(via.roll)); }
      if (via.kind === 'company') { e.detail.push('company ware'); }
    });
    Object.keys(byRecipe).forEach(function (k) { out.push(byRecipe[k]); });
  });
  return out;
}

// Armour is grouped by the body part its slots cover, not by the recipe
// family: the family is read off keywords, and a heavy cuirass a mod never
// gave ArmorCuirass (Thalmor Plate, the Alik'r Knight) is filed with the robes,
// where nothing of its kind is crafted. The biped slots are Skyrim's:
// 30 head, 31 hair, 32 body, 33 hands, 37 feet, 39 shield, 42 circlet.
function partOf(slots) {
  if (slots & 0x4) { return 'Body'; }
  if (slots & 0x200) { return 'Shield'; }
  if (slots & 0x8) { return 'Hands'; }
  if (slots & 0x80) { return 'Feet'; }
  if (slots & (0x1 | 0x2 | 0x1000)) { return 'Head'; }
  return 'Other';
}

function kindOf(e) {
  return e.type === 'ARMO' ? partOf(e.slots || 0) + ', ' + (e.armourType || 'armour') : e.family;
}

function weigh(e, crafted) {
  const rank = RANKS.indexOf(e.rank);
  const same = crafted.filter(function (c) { return c.rank === e.rank; });
  const found = [];
  const rated = !(e.type === 'ARMO' && e.armourType === 'clothing') && typeof e.stat === 'number';
  if (rated) {
    const stats = function (list) { return list.map(function (c) { return c.stat; }).filter(function (x) { return typeof x === 'number'; }); };
    if (same.length) {
      const s = stats(same);
      if (s.length && e.stat > Math.max.apply(null, s)) { found.push({ how: 'stronger', why: e.stat + ' against at most ' + Math.max.apply(null, s) + ' for the ' + s.length + ' crafted at ' + e.rank }); }
      if (s.length && e.stat < Math.min.apply(null, s)) { found.push({ how: 'weaker', why: e.stat + ' against at least ' + Math.min.apply(null, s) + ' for the ' + s.length + ' crafted at ' + e.rank }); }
    } else {
      const above = stats(crafted.filter(function (c) { return RANKS.indexOf(c.rank) > rank; }));
      const below = stats(crafted.filter(function (c) { return RANKS.indexOf(c.rank) < rank; }));
      if (above.length && e.stat > Math.max.apply(null, above)) { found.push({ how: 'stronger', why: e.stat + ' against at most ' + Math.max.apply(null, above) + ' for the ' + above.length + ' crafted at a higher rank, none at ' + e.rank }); }
      if (below.length && e.stat < Math.min.apply(null, below)) { found.push({ how: 'weaker', why: e.stat + ' against at least ' + Math.min.apply(null, below) + ' for the ' + below.length + ' crafted at a lower rank, none at ' + e.rank }); }
    }
  }
  if (same.length) {
    const mt = median(same.map(function (c) { return c.takes; }));
    const ms = median(same.map(function (c) { return c.stat; }).filter(function (x) { return typeof x === 'number'; }));
    if (mt !== null && e.takes * 2 < mt && (!rated || ms === null || e.stat >= ms)) {
      found.push({ how: 'cheaper', why: 'asks for ' + e.takes + ' against ' + mt + ' in the middle for the ' + same.length + ' crafted at ' + e.rank });
    }
  }
  return found;
}

// sources, stats and recipes are the tables; notes is game/data/craft-balance.json.
function compare(sources, stats, recipes, notes) {
  const all = entriesOf(sources, stats, recipes);
  const kinds = {};
  all.forEach(function (e) {
    const k = kindOf(e);
    if (!kinds[k]) { kinds[k] = { kind: k, crafted: [], special: [] }; }
    if (e.kinds.indexOf('crafted') >= 0) { kinds[k].crafted.push(e); }
    if (e.kinds.some(function (x) { return SPECIAL.indexOf(x) >= 0; })) { kinds[k].special.push(e); }
  });
  const reasons = (notes && notes.items) || {};
  const outliers = [];
  const alone = [];
  Object.keys(kinds).forEach(function (k) {
    const g = kinds[k];
    g.special.forEach(function (e) {
      if (!g.crafted.length) { alone.push(e); return; }
      weigh(e, g.crafted).forEach(function (f) {
        outliers.push({ desc: e.desc, name: e.name, kind: k, rank: e.rank, how: f.how, why: f.why, note: reasons[e.desc] || '' });
      });
    });
  });
  const outlying = {};
  outliers.forEach(function (o) { outlying[o.desc] = true; });
  return {
    kinds: Object.keys(kinds).sort().map(function (k) { return kinds[k]; }),
    outliers: outliers,
    unexplained: outliers.filter(function (o) { return !o.note; }),
    staleNotes: Object.keys(reasons).filter(function (d) { return !outlying[d]; }).sort(),
    alone: alone
  };
}

function rankSort(a, b) {
  const r = RANKS.indexOf(a.rank) - RANKS.indexOf(b.rank);
  if (r) { return r; }
  return a.name < b.name ? -1 : a.name > b.name ? 1 : 0;
}

function page(result, sources, stats) {
  const L = [];
  L.push('# Crafted goods against race, company, faction and quest items');
  L.push('');
  L.push('Generated from `game/data/item-sources.json`, `game/data/item-stats.json`, `game/data/recipes.json` and the reasons in ' +
    '`game/data/craft-balance.json` by `scripts/dev/Write-SystemLists.js` with every content build. ' +
    'Balance is what a thing takes to make or get plus its stats, never gold (Patrick, 22 Oct 2026). ' +
    '[Crafting balance](../crafting-balance.md) says how each outlier is weighed and what is done about one.');
  L.push('');
  L.push('Stat is the armour rating of armour and the damage of a weapon or ammunition. Takes is how many things its recipe asks for, a piece made of other pieces counted as what they take.');
  L.push('');
  L.push('## Outliers (' + result.outliers.length + ', ' + result.unexplained.length + ' not explained)');
  L.push('');
  if (result.unexplained.length) {
    L.push('Not explained: change each or give its reason in `game/data/craft-balance.json`.');
    L.push('');
    result.unexplained.forEach(function (o) { L.push('- **' + o.name + '** (`' + o.desc + '`), ' + o.kind + ', ' + o.rank + ': ' + o.how + ', ' + o.why + '.'); });
    L.push('');
  }
  const explained = result.outliers.filter(function (o) { return o.note; });
  if (explained.length) {
    L.push('| Item | Kind | Rank | How | Measured | Why it stands |');
    L.push('| --- | --- | --- | --- | --- | --- |');
    explained.forEach(function (o) { L.push('| ' + [o.name, o.kind, o.rank, o.how, o.why, clean(o.note)].join(' | ') + ' |'); });
    L.push('');
  }
  if (result.staleNotes.length) {
    L.push('Reasons in `game/data/craft-balance.json` for items that are no longer outliers: ' + result.staleNotes.map(function (d) { return '`' + d + '`'; }).join(', ') + '.');
    L.push('');
  }
  L.push('## Of a kind nobody crafts (' + result.alone.length + ')');
  L.push('');
  L.push('Nothing crafted shares their kind, so there is nothing to weigh them against.');
  L.push('');
  result.alone.slice().sort(rankSort).forEach(function (e) {
    L.push('- ' + e.name + ' (' + kindOf(e) + ', ' + e.rank + ', ' + e.detail.join(', ') + '): stat ' + (e.stat == null ? 'none' : e.stat) + ', takes ' + e.takes);
  });
  L.push('');
  L.push('## Each kind');
  result.kinds.filter(function (g) { return g.special.length; }).forEach(function (g) {
    L.push('');
    L.push('### ' + g.kind);
    L.push('');
    L.push('| Item | Got by | Maker | Rank | Takes | Asks for | Stat | Weight |');
    L.push('| --- | --- | --- | --- | --- | --- | --- | --- |');
    const rows = g.special.concat(g.crafted.filter(function (c) { return g.special.indexOf(c) < 0; }));
    rows.sort(rankSort).forEach(function (e) {
      const got = e.kinds.indexOf('crafted') >= 0 && e.kinds.length === 1 ? 'crafted' : e.detail.join(', ');
      L.push('| ' + [e.name, got, e.maker, e.rank, e.takes, e.inputs, e.stat == null ? '' : e.stat, e.weight == null ? '' : e.weight].join(' | ') + ' |');
    });
  });
  L.push('');
  L.push('## Quest items');
  L.push('');
  L.push('A quest item is drawn while a merchant\'s scarce work is open, from a rare seam its quest opens, or as a retrieval token. ' +
    'They are makings and tokens, not goods, so no crafted good is of their kind; each line says every other way the item comes into the world.');
  L.push('');
  Object.keys(sources.items).sort().forEach(function (d) {
      const it = sources.items[d];
      if ((it.sources || []).indexOf('quest') < 0) { return; }
      const other = (it.sources || []).filter(function (k) { return k !== 'quest'; });
      const q = (it.via || []).filter(function (v) { return v.kind === 'quest'; }).map(function (v) {
        return clean(v.quest || '') + (v.by ? ' by a ' + clean(v.by) + (v.rank ? ' at ' + clean(v.rank) : '') : '');
      }).join('; ');
      const st = (stats.items || {})[d];
      L.push('- ' + clean(it.name || d) + ' (`' + d + '`): ' + (q || 'quest') + '; otherwise ' + (other.length ? other.join(', ') : 'nothing') +
        (st && st.weight != null ? '; weight ' + st.weight : ''));
  });
  L.push('');
  return L.join('\n');
}

module.exports = { compare: compare, page: page, RANKS: RANKS };
