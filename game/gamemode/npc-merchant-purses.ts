// NPC MERCHANT PURSES BEGIN
// engine, when given, is mp: the ledger is kept with its pieces by plugin
// and read back in this load order's ids (#6245, packIds). The checksum is
// over what is kept.
function createPrivateMerchantLedger(fs,path,settings,references,durableWriter,engine) {
  return createPrivateEconomyLedger(fs,path,settings,'merchant',references,durableWriter,engine);
}
function createPrivateEconomyLedger(fs,path,settings,name,references,durableWriter,engine) {
  if(name!=='merchant' && name!=='dungeon-rewards') throw new Error('Unknown private economy ledger');
  const dir=path.resolve(settings.privDir || 'private'),served=path.resolve(settings.dataDir || 'data');
  function realPath(input) {
    let existing=input;const tail=[];
    while(!fs.existsSync(existing)) {
      const parent=path.dirname(existing);
      if(parent===existing) throw new Error('Merchant ledger path cannot be verified');
      tail.unshift(path.basename(existing));existing=parent;
    }
    return path.resolve(fs.realpathSync(existing),...tail);
  }
  function checkPrivate() {
    const relative=path.relative(realPath(served),realPath(dir));
    if(!relative || (!relative.startsWith('..'+path.sep) && relative!=='..' && !path.isAbsolute(relative)))
      throw new Error('Merchant ledger must be outside served resources');
  }
  checkPrivate();
  const file=path.join(dir,name+'-ledger.json'),marker=path.join(dir,name+'-ledger.initialized');
  const digest=value=>require('crypto').createHash('sha256').update(JSON.stringify(value)).digest('hex');
  const checksum=doc=>doc.bodyJournal===undefined ? digest([doc.version,doc.entries]) : digest([doc.version,doc.entries,doc.bodyJournal]);
  // The existing private marker travels with the snapshot on backups and wipes.
  // Its legacy first byte is followed by one synced line per death or stand.
  const journal=name==='dungeon-rewards' && !engine && typeof durableWriter!=='function';
  let size=1,base='',tip='',blocked=false;
  function replace(target,bytes) {
    const tmp=target+'.tmp';
    fs.writeFileSync(tmp,bytes);
    const fd=fs.openSync(tmp,'r+');
    try {fs.fsyncSync(fd);} finally {fs.closeSync(fd);}
    fs.renameSync(tmp,target);
  }
  function resetJournal() {
    blocked=true;
    replace(marker,'1');
    size=1;
    tip='';
    blocked=false;
  }
  function replay(doc) {
    const raw=fs.readFileSync(marker);
    const bytes=raw.toString('utf8');
    base=doc.sha256;
    size=raw.length;
    tip='';
    if(bytes==='1') return;
    if(!bytes.startsWith('1\n') || !bytes.endsWith('\n')) throw new Error('Incomplete dungeon journal');
    const lines=bytes.slice(2,-1).split('\n');
    // A crash after installing the snapshot can leave its already applied
    // journal in place. Never replay that over a paid or cleared body.
    const last=JSON.parse(lines[lines.length-1]);
    if(doc.bodyJournal && doc.bodyJournal===last.hash) {
      resetJournal();
      return;
    }
    for(const line of lines) {
      const {key,body,hash}=JSON.parse(line);
      // A world event's enemy is named by its slot (#10494), an outdoor camp's by its spot (#9587).
      if(!/^([0-9a-f]{1,8}:[^:]+\.es[mpl]|event:[a-z0-9-]{1,32}\/[a-z0-9-]{1,32}#[0-7]|camp:[a-z0-9-]{1,80})$/i.test(key) || (body!==null && (!body || body.kind!=='body')) ||
         hash!==digest([tip || base,key,body])) throw new Error('Invalid dungeon journal');
      if(body===null) delete doc.entries[key];
      else doc.entries[key]=body;
      tip=hash;
    }
  }
  function saveBody(key,body) {
    checkPrivate();
    if(!base || blocked || !fs.existsSync(file)) throw new Error('Dungeon ledger unavailable');
    const hash=digest([tip || base,key,body]);
    const line=(size===1?'\n':'')+JSON.stringify({key,body,hash})+'\n';
    const fd=fs.openSync(marker,'r+');
    try {
      if(fs.fstatSync(fd).size!==size) throw new Error('Dungeon journal changed');
      blocked=true;
      const written=fs.writeSync(fd,line,size,'utf8');
      if(written!==require('buffer').Buffer.byteLength(line)) throw new Error('Incomplete dungeon write');
      fs.fsyncSync(fd);
      size+=written;
      tip=hash;
      blocked=false;
    } finally {fs.closeSync(fd);}
  }
  const kept=doc=>engine ? {version:doc.version,entries:packIds(engine,doc.entries,'out','the '+name+' ledger')} : doc;
  const given=doc=>engine ? Object.assign({},doc,{entries:packIds(engine,doc.entries,'in','the '+name+' ledger')}) : doc;
  function requireMerchantEvidence() {
    if(name==='merchant' && (!fs.existsSync(file) || !fs.existsSync(marker)))
      throw new Error('Saved merchant ledger or initialization evidence is missing');
  }
  function save(state) {
    checkPrivate();
    const doc=kept(state);
    if(blocked) throw new Error('Dungeon journal needs recovery');
    const snapshot={version:doc.version,entries:doc.entries};
    if(journal) snapshot.bodyJournal=tip || null;
    const hash=checksum(snapshot);
    const bytes=JSON.stringify({...snapshot,sha256:hash});
    requireMerchantEvidence();
    if(typeof durableWriter==='function') {
      if(durableWriter(name,bytes)!==true) throw new Error('Durable merchant save acknowledgement is missing');
      return true;
    }
    fs.mkdirSync(dir,{recursive:true});
    replace(file,bytes);
    if(journal) {
      base=hash;
      // The snapshot is now committed. A failed rotation must not tell
      // the caller that payment failed and leave the old balance live.
      if(tip) {
        try { resetJournal(); }
        catch(error) { console.log('[dungeon] journal needs recovery on restart: '+error); }
      }
    }
    return true;
  }
  function load() {
    checkPrivate();
    requireMerchantEvidence();
    if(name!=='merchant' && !fs.existsSync(file)) {
      if(fs.existsSync(marker)) throw new Error('Saved merchant ledger is missing');
      if(!Array.isArray(references) || new Set(references).size!==references.length)
        throw new Error('Merchant initialization manifest is required');
      const entries=Object.create(null);
      for(const reference of references) entries[reference]=null;
      if(journal) {
        fs.mkdirSync(dir,{recursive:true});
        replace(marker,'1');
      }
      save({version:1,entries});
    }
    const stored=JSON.parse(fs.readFileSync(file,'utf8').replace(/^\uFEFF/,''));
    if(!stored || typeof stored.sha256!=='string' || stored.sha256!==checksum(stored))
      throw new Error('Saved merchant ledger integrity cannot be verified');
    const doc=given(stored);
    // Existing documents pass the native path and alias checks before use.
    requireMerchantEvidence();
    if(typeof durableWriter==='function') save(doc);
    // This marker distinguishes a first deployment from a deleted ledger.
    // Made with 'wx', so the file system says whether it was there: no look
    // first and write after, which another start could slip between
    // (CodeQL js/file-system-race, alerts 190 and 191).
    if(journal && stored.bodyJournal!==undefined && !fs.existsSync(marker)) throw new Error('Missing dungeon journal');
    if(name!=='merchant' && stored.bodyJournal===undefined) {
      let fd=-1;
      try {fd=fs.openSync(marker,'wx');}
      catch(e) {if(!e || e.code!=='EEXIST') throw e;}
      if(fd>=0) {
        try {fs.writeSync(fd,'1'); fs.fsyncSync(fd);} finally {fs.closeSync(fd);}
      }
    }
    if(journal) replay(doc);
    return doc;
  }
  return {load,save,saveBody:journal ? saveBody : undefined,durable:typeof durableWriter==='function',namespace:String(settings.thornswoodServer || 'main').toLowerCase()+':'+(path.sep==='\\' ? realPath(file).toLowerCase() : realPath(file))};
}
function npcMerchantManifest(data) {
  const kept=data.keep.filter(row=>row[6]==='trader');
  const history=data.merchantHistory===undefined ? kept.map(row=>row.slice(0,2)) : data.merchantHistory;
  if(!Array.isArray(history) || !history.length) throw new Error('Invalid merchant history manifest');
  const entries=new Map();
  for(const row of history) {
    if(!Array.isArray(row) || row.length!==2 || row.some(value=>typeof value!=='string' || !value) || entries.has(row[0]))
      throw new Error('Invalid merchant history manifest');
    entries.set(row[0],{reference:row[0],base:row[1],active:false});
  }
  for(const row of kept) {
    const identity=entries.get(row[0]);
    if(!identity || identity.base!==row[1] || identity.active) throw new Error('Active merchant catalogue disagrees with history manifest');
    identity.active=true;
  }
  return Array.from(entries.values());
}
// engine, when given, is mp: each trader's own saved copy (property) keeps
// its pieces by plugin, as the ledger does (#6245, packIds).
function createNpcMerchantPurses(api,data,storage,engine) {
  const invoke=Reflect.apply;
  if(!storage) throw new Error('A durable merchant ledger is required');
  if(data.merchantRoster!==undefined && (!data.merchantRoster || typeof data.merchantRoster!=='object' ||
      Object.keys(data.merchantRoster).length!==2 || data.merchantRoster.version!==1 ||
      data.merchantRoster.worldMode!=='alpha')) throw new Error('Invalid merchant roster');
  const owners=globalThis.__thornswoodMerchantLedgerOwners || (globalThis.__thornswoodMerchantLedgerOwners=new Map());
  const key=storage.namespace || storage;
  const prior=owners.get(key);
  if(prior && prior.busy) throw new Error('Merchant ledger writer is busy');
  const lease={busy:true};
  owners.set(key,lease);
  try {
  if(typeof storage.load!=='function' || typeof storage.save!=='function') throw new Error('A durable merchant ledger is required');
  const property='thornswoodMerchant',catalogue=new Map(),verified=new Set();
  const copyOut=state=>state===null || state===undefined || !engine ? state : packIds(engine,state,'out','a trader\'s saved copy');
  const copyIn=state=>state===null || state===undefined || !engine ? state : packIds(engine,state,'in','a trader\'s saved copy');
  let initialized=0,active=true;
  function assertOwner() {
    if(!active || owners.get(key)!==lease) throw new Error('Merchant purse service is unavailable');
  }
  function mutate(fn) {
    assertOwner();
    if(lease.busy) throw new Error('Merchant ledger writer is busy');
    lease.busy=true;
    try {return fn();} finally {lease.busy=false;}
  }
  api.makeProperty(property,{isVisibleByOwner:false,isVisibleByNeighbors:false,updateOwner:'',updateNeighbor:''});
  for(const identity of npcMerchantManifest(data)) {
    const id=api.getIdFromDesc(identity.reference);
    if(!Number.isInteger(id) || id<=0 || catalogue.has(id)) throw new Error('Invalid merchant catalogue identity');
    catalogue.set(id,identity);
  }
  let ledger=storage.load();
  assertOwner();
  function valid(state,identity) {
    return state && state.version===1 && state.reference===identity.reference && state.base===identity.base &&
      (state.revision===undefined || Number.isSafeInteger(state.revision) && state.revision>=0) &&
      Number.isInteger(state.purse) && state.purse>=0 && state.purse<=2147483647 &&
      Array.isArray(state.stock) && state.stock.every(row=>row && Number.isInteger(row.baseId) &&
        row.baseId>0 && row.baseId<=0xffffffff && row.baseId!==15 &&
      Number.isInteger(row.count) && row.count>0 && row.count<=2147483647) &&
      booksRead(state.commissions);
  }
  // Commission books (#4941). Every writer of them is
  // merchant-commission-state.js: empty() makes both books, and read(),
  // which reserve, cancel and finish return through, refuses a book missing
  // or a key that does not read. So a record with commissions but one book,
  // or a key that is not JSON [owner, job] with the owner JSON [form id,
  // plugin, profile], is never written by the game: it is damage. It is
  // refused here, where the ledger loads and every commit is checked, so the
  // let-go below and the trades only ever meet books that read. The promise
  // rows themselves are still read() at trade time, with its own refusal.
  function bookObject(book) {
    return !!book && typeof book==='object' && !Array.isArray(book);
  }
  function keyReads(name) {
    let pair=null,who=null;
    try {
      pair=JSON.parse(name);
      who=Array.isArray(pair) && pair.length===2 && typeof pair[0]==='string' && typeof pair[1]==='string' ? JSON.parse(pair[0]) : null;
    } catch(error) {return false;}
    return Array.isArray(who) && who.length===3 && Number.isSafeInteger(who[0]) && typeof who[1]==='string' && Number.isSafeInteger(who[2]);
  }
  function booksRead(commissions) {
    if(commissions===undefined) return true;
    return bookObject(commissions) && ['held','cool'].every(book=>Object.prototype.hasOwnProperty.call(commissions,book) &&
      bookObject(commissions[book]) && Object.keys(commissions[book]).every(keyReads));
  }
  // Version 2 from #2870: supply waits and commission owners name a runtime
  // character by its runtime form id. No other version is read.
  if(!ledger || ledger.version!==2 || !ledger.entries || typeof ledger.entries!=='object' || Array.isArray(ledger.entries))
    throw new Error('Saved merchant ledger cannot be verified');
  const references=new Map(Array.from(catalogue.values()).map(identity=>[identity.reference,identity]));
  // A mod can leave the world while a sale is waiting on its native receipt
  // (#10781). Only an exact former placement already on disk has an account.
  // Its ledger key is its descriptor, never a FormID in the new load order.
  if(data.merchantRetired!==undefined) {
    if(!data.merchantRoster || !Array.isArray(data.merchantRetired))
      throw new Error('Invalid retired merchant manifest');
    const retired=new Set(),plugins=new Set((data.plugins || []).map(name=>name.toLowerCase()));
    for(const pair of data.merchantRetired) {
      if(!Array.isArray(pair) || pair.length!==2 || !pair.every(value=>typeof value==='string' &&
          /^[1-9a-f][0-9a-f]{0,5}:[^:/\\]+\.es[mpl]$/i.test(value)) ||
          references.has(pair[0]) || retired.has(pair[0]) || plugins.has(pair[0].split(':')[1].toLowerCase()))
        throw new Error('Invalid retired merchant manifest');
      const [reference,base]=pair;
      retired.add(reference);
      if(!Object.prototype.hasOwnProperty.call(ledger.entries,reference)) continue;
      const identity={reference,base,active:false};
      catalogue.set(reference,identity);
      references.set(reference,identity);
    }
  }
  function isLedgerOnly(id) {
    return typeof id==='string' && catalogue.has(id);
  }
  // A trader the history names that the saved ledger has no entry for joined
  // the guild after the ledger was first written (the roster grows: #9606
  // named eight townspeople, and Dev's ledger held the 249 before them). It
  // starts as null, which is what a trader nobody has traded with is (the
  // first trade gives it its starting purse, prepareState), the same entry a
  // first start or a wipe writes for every trader. Only the alpha roster
  // allows a null purse for an active trader, so only it lets one join. An
  // entry the history does not name is still refused below: a ledger never
  // loses a trader.
  if(data.merchantRoster && data.merchantRoster.worldMode==='alpha') {
    let joined=false;
    const entries=Object.assign({},ledger.entries);
    for(const reference of references.keys()) {
      if(!Object.prototype.hasOwnProperty.call(entries,reference)) {entries[reference]=null;joined=true;}
    }
    if(joined) ledger=Object.assign({},ledger,{entries});
  }
  // ONE-TIME #9569: lets go of revision 7's dropped traders still in the saved trader ledger
  const letGo=letGoOfRevision7Traders(ledger);
  ledger=letGo.ledger;
  // END ONE-TIME #9569
  if(Object.keys(ledger.entries).length!==references.size) throw new Error('Saved merchant ledger manifest cannot be verified');
  for(const reference of Object.keys(ledger.entries)) {
    const saved=ledger.entries[reference];
    if(!references.has(reference) || (saved!==null && !valid(saved,references.get(reference))))
      throw new Error(saved && typeof saved==='object' && !booksRead(saved.commissions) ?
        'Saved merchant ledger entry '+reference+' cannot be verified: its commission books do not read' :
        'Saved merchant ledger entry cannot be verified');
  }
  // ONE-TIME #9569: lets go of revision 7's dropped traders still in the saved trader ledger, and saves it once
  // The let-go is written once, after every kept entry has read, so the next
  // start reads a ledger with the 160 and never comes here again.
  if(letGo.gone.length) {
    const acknowledgement=storage.save(ledger);
    if(storage.durable===true && acknowledgement!==true) throw new Error('Durable merchant save acknowledgement is missing');
    // TEMPORARY #9569: says once on the first start of revision 7 how many traders the ledger let go
    console.log('[merchants] revision 7: the ledger let go of '+letGo.gone.length+' traders of the mods the collection dropped, none of them holding anything of a character\'s');
    // END TEMPORARY #9569
  }
  // A STEP RUN ONCE FOR REVISION 7 (#9569). DELETE IN THE NEXT RELEASE, with
  // its call above and tests/test-9569-ledger-let-go.js.
  // Revision 7 took 97 traders out of the guild's history
  // (game/data/merchant-roster.json, #10739), every one of them placed by a
  // mod the collection dropped, and the saved ledgers of Main and Dev still
  // have an entry for each, so the count above refused them and the server
  // did not start. Measured on both servers on 29 Dec 2026: 88 of the 97 are
  // null and 9 hold the starting purse of 250 with no stock, no supply wait,
  // no commission and no trade under way. Such an entry goes here, once: one
  // the history no longer names, whose plugin is one revision 7 dropped, and
  // in which nothing names a character (a trade under way, a supply wait, a
  // commission promise or its cooling down, a quest giver's work). Its purse
  // and stock are the trader's own and go with the trader. Any other entry
  // the history does not name, and any of these that names a character, is
  // still refused, by name, below or here.
  function letGoOfRevision7Traders(saved) {
    const dropped=new Set(['anotheroakwood.esp','arena - markarth side.esp','jks skyrim.esp','north keep.esp',
      'oarsrest.esp','populated cities towns villages legendary.esp','riften expansion.esp','skyrimsewers.esp',
      'solitude arena.esp','the great city of solitude.esp','windhelmsse.esp','aaagranitehill.esp']);
    const rows=book=>!!book && typeof book==='object' && Object.keys(book).length>0;
    const entries=Object.assign({},saved.entries),gone=[];
    for(const reference of Object.keys(entries)) {
      if(references.has(reference)) continue;
      const at=reference.indexOf(':');
      if(at<1 || !dropped.has(reference.slice(at+1).toLowerCase())) continue;
      const state=entries[reference];
      if(state!==null) {
        if(!state || typeof state!=='object' || Array.isArray(state) || state.reference!==reference)
          throw new Error('Saved merchant ledger entry '+reference+' cannot be verified');
        const names=[];
        if(state.pending!==undefined && state.pending!==null) names.push('a trade under way');
        if(rows(state.supply)) names.push('a supply wait');
        if(state.commissions!==undefined && (rows(state.commissions && state.commissions.held) || rows(state.commissions && state.commissions.cool)))
          names.push('a commission');
        if(state.giver!==undefined && state.giver!==null) names.push('quest work');
        if(names.length) throw new Error('Saved merchant ledger entry '+reference+' is of a mod revision 7 dropped but holds '+names.join(', ')+' of a character, so it cannot go');
      }
      delete entries[reference];
      gone.push(reference);
    }
    return {ledger:gone.length ? Object.assign({},saved,{entries}) : saved,gone};
  }
  // END ONE-TIME #9569
  function prepare(id,owner) {
    return mutate(()=>prepareState(id,owner));
  }
  function prepareState(id,owner) {
    let saveAttempted=false;
    function assertCurrent() {
      assertOwner();
      if(owner && !owner()) throw new Error('Merchant preparation caller is revoked');
    }
    function call(target,method,...args) {
      assertCurrent();
      const fn=target[method];
      assertCurrent();
      if(target===storage && method==='save') saveAttempted=true;
      const result=invoke(fn,target,args);
      assertCurrent();
      return result;
    }
    assertCurrent();
    const identity=catalogue.get(id);
    if(!identity) return null;
    // Retired identities remain private ledger records, never live traders.
    if(!identity.active) return null;
    const actor=call(api,'getNpcAIState',id);
    if(!actor || actor.isHuman || actor.profileId>0) throw new Error('A human cannot receive an NPC merchant purse');
    if(call(api,'get',id,'baseDesc')!==identity.base) throw new Error('Merchant base does not match its authored reference');
    const storedProjection=call(api,'get',id,property);
    const projection=copyIn(storedProjection);
    if(projection!==undefined && projection!==null && !valid(projection,identity))
      throw new Error('Saved merchant state cannot be verified');
    let state=ledger.entries[identity.reference];
    if(state===null) {
      if(projection!==undefined && projection!==null) throw new Error('Merchant initialization record is missing');
      state={version:1,reference:identity.reference,base:identity.base,purse:250,stock:[]};
      const next=JSON.parse(JSON.stringify(ledger));
      next.entries[identity.reference]=state;
      // Initialization and balance commit together before the native mirror.
      try {
        assertCurrent();
        const acknowledgement=call(storage,'save',next);
        if(storage.durable===true && acknowledgement!==true) throw new Error('Durable merchant save acknowledgement is missing');
        assertCurrent();
        ledger=next;
        initialized++;
      } catch(error) {if(saveAttempted) active=false;throw error;}
    }
    // Native saves are asynchronous. A lost or older mirror uses the ledger's
    // current balance, including zero; it never creates another grant.
    assertCurrent();
    const keptProjection=copyOut(JSON.parse(JSON.stringify(state)));
    if(JSON.stringify(storedProjection)!==JSON.stringify(keptProjection)) call(api,'set',id,property,keptProjection);
    assertCurrent();
    verified.add(id);
    return JSON.parse(JSON.stringify(state));
  }
  function commit(id, nextState, expectedRevision, requireAcknowledgement, caller) {
    return mutate(()=>commitState(id,nextState,expectedRevision,requireAcknowledgement,caller));
  }
  function commitState(id, nextState, expectedRevision, requireAcknowledgement, caller) {
    assertOwner();
    const identity=catalogue.get(id);
    if(!identity) throw new Error('That is not a guild trader');
    if(!valid(nextState, identity)) throw new Error('Merchant state cannot be verified');
    const previous=ledger.entries[identity.reference];
    if(previous===null || previous===undefined) throw new Error('Merchant initialization record is missing');
    if(identity.active) {
      const actor=api.getNpcAIState(id);
      if(!actor || actor.isHuman || actor.profileId>0) throw new Error('A human cannot receive an NPC merchant purse');
      if(api.get(id,'baseDesc')!==identity.base) throw new Error('Merchant base does not match its authored reference');
    } else if(!previous.pending) throw new Error('A retired merchant can only finish a saved transfer');
    const revision=previous.revision || 0;
    const expected=expectedRevision===undefined ? (nextState.revision || 0) : expectedRevision;
    if(!Number.isSafeInteger(expected) || expected<0) throw new Error('Invalid merchant revision');
    if(revision!==expected) return null;
    if(revision>=Number.MAX_SAFE_INTEGER) throw new Error('Merchant revision is exhausted');
    if(requireAcknowledgement && storage.durable!==true)
      throw new Error('Durable merchant save acknowledgement is unavailable');
    const next=JSON.parse(JSON.stringify(ledger));
    const committed=JSON.parse(JSON.stringify(nextState));
    committed.revision=revision+1;
    next.entries[identity.reference]=committed;
    const write=storage.save;
    assertOwner();
    if(caller!==undefined && (typeof caller!=='function' || caller()!==true)) return null;
    assertOwner();
    try {
      assertOwner();
      const acknowledgement=invoke(write,storage,[next]);
      if(requireAcknowledgement && acknowledgement!==true)
        throw new Error('Durable merchant save acknowledgement is missing');
    } catch(error) {
      // A replacement may have reached disk before an error was reported.
      // Revoke this controller so stale in-memory state cannot overwrite it.
      active=false;
      throw error;
    }
    assertOwner();
    ledger=next;
    if(identity.active) api.set(id, property, copyOut(JSON.parse(JSON.stringify(committed))));
    assertOwner();
    return JSON.parse(JSON.stringify(committed));
  }
  function compareAndCommit(id, expectedRevision, nextState, caller) {
    return commit(id,nextState,expectedRevision,true,caller);
  }
  function read(id) {
    assertOwner();
    const identity=catalogue.get(id);
    return identity && ledger.entries[identity.reference] ? JSON.parse(JSON.stringify(ledger.entries[identity.reference])) : null;
  }
  function pendingRecords() {
    assertOwner();
    const pending=[];
    for(const [id,identity] of catalogue) {
      const state=ledger.entries[identity.reference];
      if(state && state.pending!==undefined && state.pending!==null) pending.push({merchantId:id,reference:identity.reference,state:JSON.parse(JSON.stringify(state))});
    }
    return pending;
  }
  function staffLedgerView(reference) {
    assertOwner();
    const identity=references.get(reference);
    if(!identity||!identity.active)return null;
    const state=ledger.entries[reference];if(!state)return {reference,purse:null,revision:null,pending:false,stock:[]};
    const stock=state.stock.map(row=>{
      const desc=typeof api.getDescFromId==='function'?String(api.getDescFromId(row.baseId)||''):'';
      const entry=row.entry||{};
      return {desc,name:String(row.name||entry.name||desc||'Goods').slice(0,100),count:row.count,
        named:typeof entry.name==='string'&&entry.name!==row.name,ageUnknown:row.ageUnknown===true};
    });
    return {reference,purse:state.purse,revision:state.revision||0,pending:!!state.pending,stock};
  }
  // Every active trader's purse and how many kinds of goods it has, for the
  // staff list, which looks once a second: nothing is copied.
  function staffRoster() {
    assertOwner();
    const out=[];
    for(const identity of catalogue.values()) {
      const state=identity.active ? ledger.entries[identity.reference] : null;
      if(state) out.push({reference:identity.reference,purse:state.purse,wares:state.stock.length});
    }
    return out;
  }
  function ledgerStates() {
    assertOwner();
    // Include inactive historical identities and null entries: a later roster
    // must never make a character's accepted work disappear from admission.
    return Array.from(catalogue,([merchantId,identity])=>({merchantId,reference:identity.reference,
      state:JSON.parse(JSON.stringify(ledger.entries[identity.reference]))}));
  }
  // LETTING GO OF A DELETED CHARACTER (#2351, #2652). who is the release
  // block's: who.profile(profile id) and who.actor(form id) say whether a
  // character is on private\deleted-characters.json. In every entry, retired
  // traders' too:
  //   supply       a supply wait keyed by [form id, profile, what] of theirs
  //                is dropped (the runtime form id, #2870)
  //   commissions  a promise the trader holds for them (commissions.held)
  //                is dropped, so its gold is the trader's to spend again
  //                and it no longer counts toward MAX_HELD; a finished one
  //                cooling down (commissions.cool) goes too. Both are keyed
  //                by the owner merchant-commission-state.js writes,
  //                [runtime form id, '', profile] for a character (#2870)
  //   a trade      still waiting on them is cleared:
  //     debit      the trader's state is still pending.previous (records()
  //                in the trading checks it), so clearing pending leaves it
  //                as it was, as a refused debit does; for a commission the
  //                promise it would have paid is dropped above
  //     credit     the trader already holds pending.next; what was due to
  //                the character goes with their pack, so next stays, and
  //                nothing stamped for them (a supply wait, a commission
  //                cooling down) is kept
  // Purse and stock are never touched: no coin or goods are made or lost.
  // A trader holding something of theirs while a trade with somebody else
  // is still waiting is not changed at all: that trade's saved snapshots
  // and terms are what the trader's state is checked against, so taking
  // the row out of the state alone would stop every trade. The release
  // list keeps this part open until that trade settles.
  // Every changed entry goes out in one acknowledged save, as
  // compareAndCommit's are, before the ledger in memory changes; a save
  // that fails revokes this service, as a failed commit does.
  // Each trader's own saved copy (property, kept with that NPC's save) is
  // let go of too, once the ledger is saved: a copy that still names them
  // is written over with what the ledger now holds for that trader. A
  // retired trader is never prepared again, so its copy would otherwise
  // keep them for good; an active one's is put right here as well rather
  // than waiting for prepare(). Only a copy that names them is written, so
  // a run whose ledger was let go at an earlier start but whose copy write
  // did not take still finds and writes that copy.
  // One shape for a character's form id (#2870); game\form-id.js is the
  // original and tests\test-2870-form-id-shape.js keeps this copy the same.
  // A runtime human's formDesc is its local hex alone; a placed form's has a
  // plugin and is never a character (formIdOf gives 0).
  function formIdOf(desc) {
    if (typeof desc !== 'string' || !/^[0-9a-f]{1,6}$/i.test(desc)) return 0;
    var local = parseInt(desc, 16);
    return local > 0 ? 0xff000000 + local : 0;
  }
  function isFormId(n) {
    return Number.isSafeInteger(n) && n > 0xff000000 && n <= 0xffffffff;
  }
  // A trader's own copy, asked of the world. The guild's history names every
  // trader it ever had, and one it no longer places is switched off in the
  // plugins, so the engine never makes them. hasForm says which those are; a
  // get for one throws, and every throw is an error in the server's log, 197
  // of them at each deletion until #10195. They have no copy to let go: only
  // prepareState and commitState write one, onto
  // an active trader in the world, and a trader who comes back is given the
  // ledger's by prepareState before anybody trades with them (#9884). A
  // refusal of either call is thrown on, and stops the part.
  function worldCopy(id) {
    return api.hasForm(id) ? {inWorld:true,copy:api.get(id,property)} : {inWorld:false,copy:undefined};
  }
  function release(who) {
    return mutate(()=>{
      const counts={merchants:0,supply:0,commissions:0,trades:0,copies:0};
      // Every form id here is the runtime form id, as on the list (#2870).
      const theirs=(id,profile)=>!!(who.profile(profile) || (isFormId(id) && who.actor(id)));
      // A commission key is JSON [owner, job], the owner JSON [form id, plugin, profile].
      const promisedTo=key=>{
        const row=JSON.parse(JSON.parse(key)[0]);
        return !!(who.profile(row[2]) || (!row[1] && theirs(row[0],0)));
      };
      // A supply wait, a commission promise or one cooling down.
      // A key that does not read names nobody.
      const snapshotNames=copy=>{
        if(!copy || typeof copy!=='object') return false;
        const supply=copy.supply && typeof copy.supply==='object' ? Object.keys(copy.supply) : [];
        if(supply.some(k=>{
          let owner=null;
          try {owner=JSON.parse(k);} catch(error) {owner=null;}
          return Array.isArray(owner) && owner.length===3 && theirs(owner[0],owner[1]);
        })) return true;
        const books=copy.commissions && typeof copy.commissions==='object' ? copy.commissions : {};
        return ['held','cool'].some(book=>books[book] && typeof books[book]==='object' && Object.keys(books[book]).some(k=>{
          try {return promisedTo(k);} catch(error) {return false;}
        }));
      };
      // Paying a commission prunes expired cooldowns, but the credit still
      // needs the previous book to verify its terms. Check both snapshots
      // in the ledger and in a trader's copy that may lag behind it (#5042).
      const tradeWith=pending=>!!(pending && pending.human && theirs(formIdOf(pending.human.desc),pending.human.profileId));
      const pendingNames=pending=>!!(pending && (snapshotNames(pending.previous) || snapshotNames(pending.next)));
      const names=copy=>!!(copy && (snapshotNames(copy) || tradeWith(copy.pending) || pendingNames(copy.pending)));
      const next=JSON.parse(JSON.stringify(ledger)),changed=[];
      let busy=0;
      for(const [id,identity] of catalogue) {
        const state=next.entries[identity.reference];
        if(!state) continue;
        let rows=0;
        for(const k of Object.keys(state.supply || {})) {
          let owner=null;
          try {owner=JSON.parse(k);} catch(error) {owner=null;}
          if(Array.isArray(owner) && owner.length===3 && theirs(owner[0],owner[1])) {delete state.supply[k];counts.supply++;rows++;}
        }
        if(state.commissions!==undefined) {
          for(const book of ['held','cool']) {
            for(const k of Object.keys(state.commissions[book])) {
              if(promisedTo(k)) {delete state.commissions[book][k];counts.commissions++;rows++;}
            }
          }
        }
        const trade=tradeWith(state.pending);
        if(!trade && !rows && !pendingNames(state.pending)) continue;
        if(state.pending && !trade) {busy++;continue;}
        if(trade) {state.pending=null;counts.trades++;}
        if(!valid(state,identity)) throw new Error('Merchant state cannot be verified');
        const revision=state.revision || 0;
        if(revision>=Number.MAX_SAFE_INTEGER) throw new Error('Merchant revision is exhausted');
        state.revision=revision+1;
        counts.merchants++;
        changed.push([id,identity,state]);
      }
      if(busy) throw new Error(busy+' trader(s) holding something of theirs are waiting on a trade with somebody else, so nothing was let go');
      if(changed.length) {
        try {
          assertOwner();
          if(storage.save(next)!==true) throw new Error('Durable merchant save acknowledgement is missing');
        } catch(error) {active=false;throw error;}
        assertOwner();
        ledger=next;
      }
      // The traders' own saved copies, retired traders' included, from the
      // ledger as it now is. A write that fails stops the part, which waits
      // for the next start and finds the copy again.
      for(const [id,identity] of catalogue) {
        assertOwner();
        if(isLedgerOnly(id)) continue;
        const held=worldCopy(id);
        if(!held.inWorld || !names(held.copy)) continue;
        const state=ledger.entries[identity.reference];
        if(names(state)) throw new Error('Merchant state still names a released character');
        api.set(id,property,state===null ? null : copyOut(JSON.parse(JSON.stringify(state))));
        assertOwner();
        counts.copies++;
      }
      return {counts,saved:true};
    });
  }
  const activeCount=Array.from(catalogue.values()).filter(identity=>identity.active).length;
  return {prepare,read,commit,compareAndCommit,pendingRecords,ledgerStates,staffLedgerView,staffRoster,release,isLedgerOnly,callerGuard:true,durable:storage.durable===true,namespace:storage.namespace,shutdown:()=>{active=false;},stats:()=>({catalogue:activeCount,retired:catalogue.size-activeCount,verified:verified.size,initialized})};
  } finally {lease.busy=false;}
}
// NPC MERCHANT PURSES END

