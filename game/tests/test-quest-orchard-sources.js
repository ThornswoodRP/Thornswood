'use strict';
const assert=require('node:assert/strict');
const {createQuestOrchardSources}=require('../../game/quest-resource-sources');
const rows=require('../../game/data/merchant-orchard.json').sources;
const orchardFixture=require('../../tests/quest-orchard-fixture');
function fixture() {
 const f=orchardFixture(rows);
 f.objects.set(10,{locationalData:{cellOrWorldDesc:rows[0].world,pos:rows[0].position.slice()}});
 return f;
}
for(const defect of ['none','disabled','moved','reach','actor-world','produce','base','deleted']) {
 const f=fixture(),sources=createQuestOrchardSources(f.mp,rows),ref=f.id(rows[0].reference);
 if(defect==='disabled')f.objects.get(ref).isDisabled=true;
 if(defect==='moved')f.objects.get(ref).locationalData.pos[0]+=129;
 if(defect==='reach')f.objects.get(10).locationalData.pos[0]+=401;
 if(defect==='actor-world')f.objects.get(10).locationalData.cellOrWorldDesc='elsewhere';
 if(defect==='produce')f.records.get(f.id(rows[0].base)).record.fields[0].data.writeUInt32LE(15);
 if(defect==='base')f.objects.get(ref).baseDesc='other';
 if(defect==='deleted')f.records.get(ref).record.flags=0x20;
 assert.equal(sources.verify(10,ref),defect==='none',defect);
}
{
 const f=fixture(),bad=JSON.parse(JSON.stringify(rows));bad[0].position=Array(3);
 assert.throws(()=>createQuestOrchardSources(f.mp,bad));
}
console.log('PASS ten exact native orchard references, apple produce, original placements, reach and live refusal boundaries');
console.log('1 passed, 0 failed');
