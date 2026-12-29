'use strict';
// Build-time evidence for public delivery goods. Delivery never claims that
// the accepting character personally made or harvested the supplied items.
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const hash=value=>require('node:crypto').createHash('sha256').update(JSON.stringify(value)).digest('hex');
const ranks=['novice','advanced','expert','master'];
const recipeFields=['owner','half','rank','out','makes','bench','inputItems','needs'];
function publicRecipe(source,reference,row) {
 return row&&row.fires===true&&row.book!=='cut'&&row.roll===undefined&&row.race===''&&row.inputsWithNoProducer===0&&
  ranks.includes(row.rank)&&Array.isArray(row.inputItems)&&row.inputItems.length>0&&
  row.inputItems.every(input=>input.suppliedBy&&ranks.includes(input.suppliedAt))&&
  (source.roles.evidence[row.out]||[]).includes(row.owner+':recipe:'+reference+':out');
}
// A class's own bench work (classWork in recipes.json, #4675): the charcoal a
// Woodcutter burns at the kiln (#9572). No profession owns it, so the guild
// trader that buys and sells it is the one Build-MerchantRoleTables.py names
// for the class, and its evidence says so.
const classFields=['cls','rank','out','makes','bench'];
function publicClassWork(source,reference,row) {
 return !!row&&typeof row.cls==='string'&&ranks.includes(row.rank)&&
  classTrader(source,reference,row)!==null;
}
function classTrader(source,reference,row) {
 const entry=(source.roles.evidence[row.out]||[]).find(value=>value.endsWith(':classwork:'+reference+':out'));
 return entry?entry.slice(0,entry.indexOf(':')):null;
}
// #4208. Skyrim ORs each condition with the next while the flag is
// set. A separate group must pass even if an earlier race check passed.
// These are GetStage, GetStageDone, GetQuestCompleted and GetVMQuestVariable.
const questChecks=new Set([58,59,543,629]);
function needsVanillaQuest(needs) {
 let questOnly=true;
 for(let i=0;i<needs.length;i++) {
  if(!questChecks.has(needs[i].function))questOnly=false;
  if(!needs[i].or||i===needs.length-1) {
   if(questOnly)return true;
   questOnly=true;
  }
 }
 return false;
}
// Published parcel hashes cannot change. Keep their existing gaps named
// until the recipe is repaired or the quest is retired. A newly published
// job or another good on the same job must have an ungated source.
function checkCommissionSources(rows,source) {
 const available=producerMinimum(source,true);
 const known=source.commissionQuestGates;
 for(const row of rows) {
  if(row.kind!=='commission')continue;
  for(const good of row.goods) {
   if(!good.recipe||available.has(good.item))continue;
   const actual=source.recipes[good.recipe.reference];
   if(!actual||!needsVanillaQuest(actual.needs))continue;
   if((known[row.id]||[]).includes(good.item)&&source.published?.[row.id]===hash(row))continue;
   throw Error('Only a vanilla quest supplies '+good.item+' for '+row.id+'.');
  }
 }
}
function producerMinimum(source,withoutVanillaQuests=false) {
 const minimum=new Map(),put=(item,rank)=>minimum.set(item,Math.min(minimum.get(item)??9,rank));
 for(const [reference,row]of Object.entries(source.recipes))if(publicRecipe(source,reference,row)&&
  (!withoutVanillaQuests||!needsVanillaQuest(row.needs)))
  put(row.out,Math.max(ranks.indexOf(row.rank),...row.inputItems.map(input=>ranks.indexOf(input.suppliedAt))));
 for(const [reference,row]of Object.entries(source.classWork||{}))if(publicClassWork(source,reference,row))
  put(row.out,ranks.indexOf(row.rank));
 for(const row of Object.values(source.harvests))if(ranks.includes(row.rank))put(row.produce,ranks.indexOf(row.rank));
 for(const row of Object.values(source.ores))if(ranks.includes(row.rank))put(row.ore,ranks.indexOf(row.rank));
 return minimum;
}
// A commission is admitted on a field-for-field copy of today's source rows.
// Once published (source.published, the activation manifest's id -> sha256)
// its definition is immutable and accepted jobs are bound to its hash, so a
// later change to a row it copied (a recipe moved to its trade's bench, #3120)
// cannot be copied into it. A published one is held to its pin instead, and
// each good to a source that still makes it at no higher rank than its tier.
function validateRankedQuests(doc,source) {
 const fail=()=>{throw Error('Ranked commission source evidence cannot be verified.');};
 const pins=source.published||{};
 doc=JSON.parse(JSON.stringify(doc));
 if(!doc||doc.version!==1||doc.active!==false||doc.complete!==false||!Array.isArray(doc.quests))fail();
 const ids=new Set(),objectives=new Set();
 checkCommissionSources([...source.legacy,...doc.quests],source);
 const minimum=producerMinimum(source);
 for(const row of [...source.legacy,...doc.quests]) {
  if(!row||ids.has(row.id))fail();ids.add(row.id);
  if(row.kind==='commission') {
   const objective=row.goods.map(good=>good.item).sort().join('|');
   if(objectives.has(objective))fail();objectives.add(objective);
  }
 }
 return doc.quests.map(row=>{
  const tier=ranks.indexOf(row.tier),merchant=row.merchant;
  const pinned=Object.prototype.hasOwnProperty.call(pins,row.id);
  if(pinned&&hash(row)!==pins[row.id])fail();
  const copied=(proof,actual)=>pinned||same(proof,actual);
  let gate;try{gate=source.gates.validate(row.gate);}catch(error){fail();}
  if(!/^q-[a-z0-9-]{1,46}$/.test(row.id)||typeof row.name!=='string'||!row.name.trim()||typeof row.text!=='string'||!row.text.trim()||
    row.kind!=='commission'||row.deliveryVersion!==2||tier<0||gate.open===true||gate.rank!==row.tier||
    row.cooldownHours!==[6,12,24,48][tier]||!same(row.reward,{source:'merchant-purse',pricing:'submitted-hold-price'})||
    !source.roster.some(candidate=>same(candidate,merchant))||!Array.isArray(row.goods)||row.goods.length<2||row.goods.length>5)fail();
  const table=source.roles.tables[merchant.role];let batches=0,masterBatches=0,expertBatches=0,highest=-1;
  const types={};
  for(const good of row.goods) {
   const record=source.roles.records[good.item];
   if(!record||!table.buy.includes(good.item)||
     record.flags&0x20||['ARMO','WEAP'].includes(record.type)&&record.flags&4||
     !Number.isSafeInteger(good.count)||good.count<1||good.count>100000||
     ['recipe','classWork','harvest','mining'].filter(key=>good[key]).length!==1)fail();
   types[good.item]=record.type;
   let rank;
   if(good.recipe) {
    const proof=good.recipe,actual=source.recipes[proof.reference];
    if(!publicRecipe(source,proof.reference,actual)||actual.out!==good.item||
      !copied(proof,{reference:proof.reference,...Object.fromEntries(recipeFields.map(key=>[key,actual[key]]))})||
      !actual.inputItems.every(item=>item.suppliedBy&&ranks.indexOf(item.suppliedAt)>=0&&ranks.indexOf(item.suppliedAt)<=tier))fail();
    rank=ranks.indexOf(actual.rank);const quantity=Math.ceil(good.count/actual.makes);
    if(!Number.isSafeInteger(quantity)||quantity<1)fail();
    batches+=quantity;if(rank===3&&minimum.get(good.item)===3)masterBatches+=quantity;
    if(rank===2&&actual.owner==='Tailor'&&minimum.get(good.item)===2)expertBatches+=quantity;
   }else if(good.classWork) {
    const proof=good.classWork,actual=(source.classWork||{})[proof.reference];
    if(!publicClassWork(source,proof.reference,actual)||actual.out!==good.item||
      !copied(proof,{reference:proof.reference,...Object.fromEntries(classFields.map(key=>[key,actual[key]]))})||
      classTrader(source,proof.reference,actual)!==merchant.role)fail();
    rank=ranks.indexOf(actual.rank);const quantity=Math.ceil(good.count/actual.makes);
    if(!Number.isSafeInteger(quantity)||quantity<1)fail();
    batches+=quantity;if(rank===3&&minimum.get(good.item)===3)masterBatches+=quantity;
   }else if(good.harvest) {
    const proof=good.harvest,actual=source.harvests[proof.reference];
    if(!actual||!copied(proof,{reference:proof.reference,...actual})||actual.produce!==good.item||merchant.role!=='Alchemist')fail();
    rank=ranks.indexOf(actual.rank);
   }else {
    const proof=good.mining,actual=source.ores[proof.reference];
    if(!actual||!copied(proof,{reference:proof.reference,...actual})||actual.ore!==good.item||
      merchant.role!=='Smith'||row.gate.classKey!=='miner')fail();
    rank=ranks.indexOf(actual.rank);
   }
   const producerRank=minimum.get(good.item);
   if(rank<0||rank>tier||producerRank===undefined)fail();highest=Math.max(highest,producerRank);
  }
  // Preserve the first published mixed six-batch order exactly. Later Master
  // logistics use six Expert batches; copying its title or ID is insufficient.
  const firstOrder=row.id==='q-whiterun-tailor-winter-vestments'&&require('node:crypto').createHash('sha256')
   .update(JSON.stringify(row)).digest('hex')==='68f0406f1fe3db80d3b820d13413c0419a960da038eef3a54ac103091d9af2e0';
  if(Object.keys(types).length!==row.goods.length||highest!==tier&&!(tier===3&&merchant.role==='Tailor'&&highest===2&&batches>=6&&expertBatches>=(firstOrder?3:6))||
    tier===3&&highest===3&&masterBatches===1)fail();
  return {...row,itemTypes:types};
 });
}
module.exports={validateRankedQuests,needsVanillaQuest};
