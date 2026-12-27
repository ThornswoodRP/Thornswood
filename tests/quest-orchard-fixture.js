'use strict';
const standInEngine = require('./stand-in-engine');

function orchardFixture(rows) {
  const ids = new Map(), descs = new Map(), records = new Map(), objects = new Map();
  let next = 0x7000000;
  function record(desc, type, fields = []) {
    if (ids.has(desc)) return ids.get(desc);
    const id = next++;
    ids.set(desc, id);
    descs.set(id, desc);
    records.set(id, { record: { id, type, flags: 0, fields }, toGlobalRecordId: raw => raw });
    return id;
  }
  function formField(type, id) {
    const data = Buffer.alloc(4);
    data.writeUInt32LE(id);
    return { type, data };
  }
  for (const row of rows) {
    const item = record(row.item, row.itemType);
    const base = record(row.base, 'FLOR', [formField('PFIG', item)]);
    record(row.world, 'WRLD');
    const data = Buffer.alloc(24);
    row.position.forEach((value, i) => data.writeFloatLE(value, 4 * i));
    const id = record(row.reference, 'REFR', [formField('NAME', base), { type: 'DATA', data }]);
    objects.set(id, {
      baseDesc: row.base,
      isDisabled: false,
      locationalData: { cellOrWorldDesc: row.world, pos: row.position.slice() }
    });
  }
  return {
    id: desc => ids.get(desc), objects, records,
    mp: standInEngine({
      getIdFromDesc: desc => ids.get(desc),
      getDescFromId: id => descs.get(id),
      lookupEspmRecordById: id => records.get(id),
      get: (id, key) => objects.get(id)?.[key]
    })
  };
}

module.exports = orchardFixture;
