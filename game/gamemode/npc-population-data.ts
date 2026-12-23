// NPC POPULATION DATA BEGIN
// The catalogue of the NPCs the server keeps, from game/data/npc-population.json:
// scripts/dev/Build-NpcPopulation.py writes it as the table NPC_POPULATION_DATA (#5191).
const NPC_POPULATION_DATA = table('NPC_POPULATION_DATA');
// NPC POPULATION DATA END
// How long each attack the game plays runs and when its blows land, by
// race graph, attack and weapon (#8986): scripts/dev/Build-AttackTimings.py
// writes it as the table ATTACK_TIMINGS, and the NPC startup hands it to the
// engine, which swings a server NPC only by it.
const ATTACK_TIMINGS = table('ATTACK_TIMINGS');
