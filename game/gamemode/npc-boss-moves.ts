/*
  THE BOSSES' OWN MOVES (#10553). Patrick, 27 Dec 2026, on bosses that fight
  like the enemies in the hall before them: "Tiers 4 and 5 together. Four or
  five moves, shared by all of them, so a draugr lord always fights like a
  draugr lord." Which of the five a boss has goes by its kind:

    call   once, at half its health: the undead raise up to two of their dead
           that lie near, anybody else calls up to three friends of the room
    slam   a power attack that throws down everybody close to it as it lands
    burst  the same from somebody with no power attack, a dragon priest: it
           stands still for a moment and throws everybody back from it
    rush   it leaves whoever is in front of it for somebody who stands far
           off, and strikes them down when it gets there
    guard  its shield stays up for a while, and it bashes out of it
    fury   in the last quarter of its health, power attacks and nothing else

  The runtime asks act() before an ordinary blow, in a fight, for a boss of
  tier 4 or 5 (the engine's difficultyTier). true: the boss is busy with a
  move and does nothing else this step. What a boss has going is on its actor
  as plain data (a.boss), so a gamemode reload carries it on.
*/
const NPC_BOSS_FROM=4;
const NPC_BOSS_KINDS={undead:['call','slam','fury'],dragonpriest:['call','burst'],people:['call','rush','guard','fury'],
  falmer:['call','rush','guard'],vampire:['call','rush','fury'],dwarven:['slam','rush'],other:['slam','rush','fury']};
const NPC_BOSS_CALLS=0.5,NPC_BOSS_FURY=0.25,NPC_BOSS_RAISES=2;
const NPC_BOSS_CLOSE=220,NPC_BOSS_BURST=350,NPC_BOSS_FAR=700;
// ms: between two of one move, how long a burst is seen coming, how long a
// boss stays behind its shield and how long it is after somebody far off.
const NPC_BOSS_EVERY={slam:12000,burst:14000,rush:20000,guard:15000},NPC_BOSS_WARNS=1200,NPC_BOSS_GUARDS=2500,NPC_BOSS_CHASES=8000;
function npcBossMoves(species) {
  const kin=npcKin(species);
  return /^dragonpriest/.test(String(species || '').toLowerCase()) ? NPC_BOSS_KINDS.dragonpriest : NPC_BOSS_KINDS[kin] || NPC_BOSS_KINDS.other;
}
/*
  tools, from the runtime:
    strike(a,target,blow)   the engine's swing, power attack or bash
    guard(a,ms)             raises its shield for that long; false when it can't
    near(a,range)           the people within range of it that it can fight, nearest first: {id,d}
    throwDown(id,by)        the combat blocks' (__thornswoodBlows)
    call(a,most)            brings living friends of the room
    raise(a,most)           stands dead friends up; how many
    after(a,id,ms)          makes it go for this person for that long
*/
function createNpcBossMoves(tools) {
  const throwAll=(a,range)=>tools.near(a,range).forEach(({id})=>tools.throwDown(id,a.id));
  function act(a,s,target,info) {
    const has=npcBossMoves(a.policy.species),at=info.at;
    // The first of each comes a few seconds into the fight.
    const b=a.boss || (a.boss={called:false,slam:at+4000,burst:at+4000,rush:at+8000,guard:at+6000,blow:null,warned:0,after:0});
    // A slam under way: everybody close is thrown as its blow lands. A
    // stagger ends the swing, and with it the throw.
    if(b.blow) {
      if(s.swingEndsIn>0 && s.swingHitsIn>0) return true;
      const landed=s.swingEndsIn>0,only=b.blow.only;
      b.blow=null;
      if(landed) {
        if(!only) throwAll(a,NPC_BOSS_CLOSE);
        else if(tools.near(a,NPC_BOSS_CLOSE).some(p=>p.id===only)) tools.throwDown(only,a.id);
        return true;
      }
    }
    if(b.warned) {
      if(at-b.warned<NPC_BOSS_WARNS) return true;
      b.warned=0;throwAll(a,NPC_BOSS_BURST);
      return true;
    }
    if(has.includes('call') && !b.called && info.health<=NPC_BOSS_CALLS) {
      b.called=true;
      const undead=npcKin(a.policy.species)==='undead';
      if(!undead || !tools.raise(a,NPC_BOSS_RAISES)) tools.call(a,3);
    }
    if(has.includes('burst') && at>=b.burst && tools.near(a,NPC_BOSS_BURST).length) {
      b.burst=at+NPC_BOSS_EVERY.burst;b.warned=at;
      return true;
    }
    if(b.after && (b.after!==target || at>=b.chaseUntil)) b.after=0;
    if(has.includes('rush') && !b.after && at>=b.rush) {
      const far=tools.near(a,Infinity).filter(p=>p.id!==target && p.d>=NPC_BOSS_FAR).pop();
      if(far && tools.after(a,far.id,NPC_BOSS_CHASES)) {
        b.rush=at+NPC_BOSS_EVERY.rush;b.after=far.id;b.chaseUntil=at+NPC_BOSS_CHASES;
        return false;
      }
    }
    if(!info.arrived || s.swingEndsIn>0) return false;
    const heavy=info.moves.power;
    if(b.after && heavy && tools.strike(a,target,'power')) {b.blow={only:target};b.after=0;return true;}
    if(has.includes('slam') && heavy && at>=b.slam && tools.strike(a,target,'power')) {
      b.slam=at+NPC_BOSS_EVERY.slam;b.blow={only:0};
      return true;
    }
    if(has.includes('fury') && heavy && info.health<=NPC_BOSS_FURY) {
      tools.strike(a,target,'power');
      return true;
    }
    if(has.includes('guard') && at>=b.guard && info.moves.shield && tools.guard(a,NPC_BOSS_GUARDS)) {
      b.guard=at+NPC_BOSS_EVERY.guard;a.next=info.moves.bash ? 'bash' : 'swing';
      return true;
    }
    return false;
  }
  return {act};
}
