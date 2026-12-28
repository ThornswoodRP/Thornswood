'use strict';
// The traders' work for mages (#10545), from game/data/mage-work.json to the
// rows game/gamemode/written-quests.ts carries out, and the goods those jobs
// take with their starting reward prices (#6180). Build-MerchantTables.js
// writes both into its tables. Every spell, trader and piece is looked up
// here, so a job nobody could finish stops the build.
const RANKS = ['novice', 'advanced', 'expert', 'master'];
const word = s => s.charAt(0).toUpperCase() + s.slice(1);
const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);

// What a kill step's creature is called: one, and more than one. The creature
// itself is told by game/gamemode/mage-work.ts (CREATURES).
const CREATURES = { skeever: 'skeevers', wolf: 'wolves', bear: 'bears', troll: 'trolls', spider: 'spiders', undead: 'undead', bandit: 'bandits' };

/**
 * source is mage-work.json; traders byRef of merchant-traders.json; spells the
 * book (TABLE.spells); tomes [{item, name, school, rank, spell}] and scrolls the
 * same, everything a mage can write.
 */
function mageWork(source, { traders, spells, lost, tomes, scrolls }) {
  function stop(id, why) { throw new Error('Mage work ' + id + ': ' + why); }
  if (source.version !== 1 || !Array.isArray(source.jobs)) stop('file', 'it is not a list of jobs.');
  const refOf = {};
  for (const ref of Object.keys(traders)) refOf[traders[ref].role + ', ' + traders[ref].locationName] = ref;
  const rankOf = {};
  for (const school of Object.keys(spells)) for (const rank of RANKS) for (const name of spells[school][rank] || []) rankOf[name] = { school, rank };
  const goods = {};
  const taken = new Set();
  const rows = source.jobs.map(job => {
    const { id, school, rank } = job;
    if (id !== 'm-' + school + '-' + rank + '-' + (/\d$/.exec(id) || [''])[0] || taken.has(id)) stop(id, 'its id is not its school, rank and number.');
    taken.add(id);
    if (!own(spells, school) || !RANKS.includes(rank)) stop(id, 'there is no such school or rank.');
    const giver = refOf[job.trader];
    if (!giver) stop(id, 'nobody is ' + job.trader + '.');
    const steps = [];
    let at = '';
    for (const step of job.steps) {
      if (!Number.isInteger(step.count) && step.do !== 'talk') stop(id, 'a step has no count.');
      for (const name of (step.spells || []).concat(step.spell || [])) {
        const book = own(rankOf, name) ? rankOf[name] : null;
        if (!book || book.school !== school || RANKS.indexOf(book.rank) > RANKS.indexOf(rank)) stop(id, 'a ' + word(rank) + ' of ' + word(school) + ' cannot know ' + name + '.');
        if (lost.includes(name)) stop(id, name + ' is a lost spell.');
      }
      if (step.do === 'cast') {
        const place = own(source.places, step.at) ? source.places[step.at] : null;
        if (!place) stop(id, 'there is no place ' + step.at + '.');
        if (at !== step.at) steps.push({ do: 'go', name: place.name, cell: place.cell, pos: place.pos });
        at = step.at;
        steps.push(step.spells ? { do: 'cast', name: step.spells.join(' or '), spells: step.spells, count: step.count } :
          { do: 'cast', name: 'any ' + word(step.rank) + ' ' + word(school) + ' spell', school, rank: step.rank, count: step.count });
      } else if (step.do === 'write') {
        const made = (step.what === 'tome' ? tomes : step.what === 'scroll' ? scrolls : [])
          .filter(good => step.spell ? good.spell === step.spell : good.school === school && good.rank === rank);
        if (!made.length) stop(id, 'a mage writes no such ' + step.what + '.');
        for (const good of made) goods[good.item] = { item: good.item, name: good.name, gold: source.worth[step.what][good.rank] };
        const name = (step.what === 'tome' ? word(rank) + ' ' + word(school) + ' tome' : step.spell ? 'Scroll of ' + step.spell : word(rank) + ' ' + word(school) + ' scroll') + (step.count > 1 ? 's' : '');
        const named = step.spell && step.count > 1 ? 'Scrolls of ' + step.spell : name;
        steps.push(Object.assign({ do: 'write', what: step.what, name: named, count: step.count }, step.spell ? { spells: [step.spell] } : { school, rank }));
        steps.push({ do: 'bring', written: true, name: named, count: step.count });
      } else if (step.do === 'kill') {
        if (!own(CREATURES, step.creature)) stop(id, 'there is no creature ' + step.creature + '.');
        steps.push({ do: 'kill', name: CREATURES[step.creature], creature: step.creature, count: step.count,
          by: step.with === 'called' ? { called: true, name: 'a creature you called' } : { school, name: word(school) } });
      } else if (step.do === 'heal') {
        steps.push({ do: 'heal', name: step.count + ' hurt people', count: step.count });
      } else if (step.do === 'talk') {
        const who = refOf[step.trader];
        if (!who) stop(id, 'nobody is ' + step.trader + '.');
        steps.push({ do: 'talk', who, name: 'the ' + step.trader });
      } else stop(id, 'there is no step ' + step.do + '.');
    }
    return { work: true, id, name: word(rank) + ': ' + job.name, text: job.text, giver, giverName: job.trader,
      gate: { profession: 'mage', school, rank }, who: word(rank) + ' Mage, ' + word(school),
      steps, gold: source.gold[rank], items: [], hours: source.hours, map: true, compass: true };
  });
  return { rows, goods: Object.values(goods) };
}
module.exports = { mageWork, CREATURES };
