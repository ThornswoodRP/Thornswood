// NPC SERVER RUNTIME BEGIN
/*
  HOW AN ENEMY FIGHTS, BY TIER AND BY KIND (#10552). What the shared NPC
  runtime (npc-server-runtime.ts, whose block starts here) asks when it
  chooses a blow, looks for friends or loses heart. Only rules and numbers:
  what is done with them is the runtime's.

  Patrick, 27 Dec 2026: "Tier 1 and the open world: plain swings, now and then
  a shield goes up. Tier 2 and 3: power attacks you can see coming. Tier 4 and
  up: they also bash you when you hide behind your shield." Until then every
  enemy made one plain swing after another in every tier.
*/
// Whose friend an enemy is, from its species in the population catalogue:
// those of one kind come when one of them calls.
const NPC_PEOPLE=/^(argonian|breton|darkelf|elder|highelf|imperial|khajiit|nord|orc|redguard|woodelf)$/;
const NPC_KIN=[[/vampire/,'vampire'],[NPC_PEOPLE,'people'],[/^(draugr|skeleton|dragonpriest)/,'undead'],
  [/^(falmer|chaurus)/,'falmer'],[/^dwarven/,'dwarven'],[/riekling/,'riekling'],[/^spriggan/,'spriggan'],[/wolf|deathhound/,'wolf']];
function npcKin(species) {
  const name=String(species || '').toLowerCase();
  const found=NPC_KIN.find(([names])=>names.test(name));
  return found ? found[1] : name;
}
// How often its next blow is a raised shield or a power attack, by tier: 0 is
// a place without one, which is the open world.
const NPC_BLOWS=[[2,{guard:0.12,power:0}],[4,{guard:0.18,power:0.25}],[Infinity,{guard:0.22,power:0.35}]];
const NPC_BASHES_FROM=4;
// What it does next. moves is what its race, its weapon and its shield allow
// (getServerNpcMoves), roll a number from 0 up to 1.
function npcNextBlow(tier,moves,roll) {
  const odds=NPC_BLOWS.find(([below])=>tier<below)[1];
  if(moves.shield && roll<odds.guard) return 'guard';
  if(moves.power && roll>=1-odds.power) return 'power';
  return 'swing';
}
// How long a shield stays up, in ms.
const npcGuardFor=roll=>1200+Math.round(roll*1300);
/*
  WHEN SOMEBODY RUNS (Patrick, 27 Dec 2026: "They only run. Nobody kneels").
  People only, and only when alone or nearly dead: the share of its health it
  has left at which one runs with no friend near, and with friends, by how
  brave the game made it (confidence, 1 cautious to 4 foolhardy; 0, cowardly,
  runs from the start and always did). The undead, machines and beasts never
  give up.
*/
const NPC_RUNS=[null,{alone:0.6,among:0.3},{alone:0.5,among:0.2},{alone:0.4,among:0.15},{alone:0.3,among:0.1}];
function npcRuns(confidence,health,alone) {
  const at=NPC_RUNS[confidence];
  return !!at && health<=(alone ? at.alone : at.among);
}
