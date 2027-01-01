// MERCHANT TRADING BUNDLE BEGIN
const MERCHANT_TRADING = (function () {
const module = { exports: {} };
const MERCHANT_GUILD_SITES = table('MERCHANT_GUILD_SITES');
const MERCHANT_COMMISSION_STATE = (function () { const module = {exports:{}};
'use strict';

// Promise existing NPC gold before asking for goods. This state belongs to
// the same private ledger entry as the purse, never a character projection.
const WAIT=6*60*60*1000,MAX_GOLD=2147483647,MAX_HELD=100,MAX_COOL=1024;
const CADENCES=[6,12,24,48];
const owns=(value,key)=>Object.prototype.hasOwnProperty.call(value,key);
const integer=(value,min,max=Number.MAX_SAFE_INTEGER)=>Number.isSafeInteger(value)&&value>=min&&value<=max;
const object=value=>value&&typeof value==='object'&&!Array.isArray(value);
const fields=(value,keys)=>object(value)&&Object.keys(value).length===keys.length&&keys.every(key=>owns(value,key));
const copy=value=>JSON.parse(JSON.stringify(value));
const job=id=>typeof id==='string'&&/^q-[a-z0-9-]{1,46}$/.test(id);
// One shape for a character's form id (#2870); game\form-id.js is the
// original and tests\test-2870-form-id-shape.js keeps this copy the same.
function formIdOf(desc) {
  if (typeof desc !== 'string' || !/^[0-9a-f]{1,6}$/i.test(desc)) return 0;
  var local = parseInt(desc, 16);
  return local > 0 ? 0xff000000 + local : 0;
}
function isFormId(n) {
  return Number.isSafeInteger(n) && n > 0xff000000 && n <= 0xffffffff;
}
// A runtime character (formDesc the local hex alone) owns by its runtime form
// id, [0xff000000 | local, '', profile]; a placed form (hex:plugin) keeps
// [local, plugin, profile]. The merchant ledger stores these strings, so its
// version is 2 from #2870. A version 1 ledger, whose owners were
// [local, '', profile], is not read: the alpha reset replaces it.
function owner(human) {
 if(!human||!integer(human.profileId,1,MAX_GOLD)||typeof human.desc!=='string')return '';
 const match=/^([0-9a-f]{1,6})(?::([^:/\\\x00-\x1f\x7f]+\.(?:esm|esp|esl)))?$/i.exec(human.desc);
 if(!match||!(parseInt(match[1],16)>0))return '';
 return JSON.stringify(match[2]?[parseInt(match[1],16),match[2].toLowerCase(),human.profileId]:[formIdOf(match[1]),'',human.profileId]);
}
function ownerString(value) {
 if(typeof value!=='string')return false;
 try {
  const row=JSON.parse(value);
  return Array.isArray(row)&&row.length===3&&typeof row[1]==='string'&&(row[1]?integer(row[0],1,0xffffff):isFormId(row[0]))&&
   (!row[1]||/^[^:/\\\x00-\x1f\x7f]+\.(?:esm|esp|esl)$/.test(row[1]))&&row[1]===row[1].toLowerCase()&&
   integer(row[2],1,MAX_GOLD)&&JSON.stringify(row)===value;
 }catch(error){return false;}
}
function key(human,id) {const who=owner(human);return who&&job(id)?JSON.stringify([who,id]):'';}
function keyParts(value) {
 try {const row=JSON.parse(value);return Array.isArray(row)&&row.length===2&&ownerString(row[0])&&job(row[1])&&
  JSON.stringify(row)===value?row:null;}catch(error){return null;}
}
function empty(){return {v:1,serial:0,held:{},cool:{}};}
function item(value) {
 return fields(value,['baseId','name'])&&integer(value.baseId,1,0xffffffff)&&value.baseId!==15&&
  typeof value.name==='string'&&!!value.name.trim()&&value.name.length<=160&&!/[\x00-\x1f\x7f]/.test(value.name);
}
function goods(value) {
 if(!Array.isArray(value)||value.length<1||value.length>5)return false;
 const seen=new Set();
 for(let i=0;i<value.length;i++) {
  if(!owns(value,i))return false;
  const row=value[i];
  if(!fields(row,['item','count','unit'])||!item(row.item)||seen.has(row.item.baseId)||
    !integer(row.count,1,100000)||!integer(row.unit,0,MAX_GOLD)||!integer(row.count*row.unit,0,MAX_GOLD))return false;
  seen.add(row.item.baseId);
 }
 return integer(value.reduce((sum,row)=>sum+row.count*row.unit,0),0,MAX_GOLD);
}
function cooldownAt(value){return Array.isArray(value)?value[0]:value;}
function cooldownWait(value){return Array.isArray(value)?value.length===3?value[1]*1000:value[1]*3600000:WAIT;}
function abandonedCooldown(value){return Array.isArray(value)&&value.length===3&&value[2]==='left';}
function read(raw) {
 if(raw===undefined)return empty();
 function bad(){throw Error('Saved commission promises cannot be verified.');}
 if(!fields(raw,['v','serial','held','cool'])||![1,2].includes(raw.v)||!integer(raw.serial,0)||!object(raw.held)||!object(raw.cool)||
   Object.keys(raw.held).length>MAX_HELD||Object.keys(raw.cool).length+Object.keys(raw.held).length>MAX_COOL)bad();
 const tokens=new Set();
 for(const name of Object.keys(raw.held)) {
  const parts=keyParts(name),row=raw.held[name];
  const bundle=raw.v===2&&object(row)&&owns(row,'goods');
  if(!parts||!fields(row,bundle?['token','owner','job','hash','goods','hours','gold','at']:['token','owner','job','hash','item','count','unit','gold','at'])||
    !integer(row.token,1,raw.serial)||tokens.has(row.token)||row.owner!==parts[0]||row.job!==parts[1]||
    typeof row.hash!=='string'||!/^[0-9a-f]{64}$/.test(row.hash)||
    !integer(row.gold,0,MAX_GOLD)||!integer(row.at,1)||owns(raw.cool,name))bad();
  if(bundle) {
   if(!goods(row.goods)||!CADENCES.includes(row.hours)||row.gold!==row.goods.reduce((sum,part)=>sum+part.count*part.unit,0))bad();
  }else if(!item(row.item)||!integer(row.count,1,100000)||!integer(row.unit,0,MAX_GOLD)||row.gold!==row.count*row.unit)bad();
  tokens.add(row.token);
 }
 for(const name of Object.keys(raw.cool)) {
  const stamp=raw.cool[name],bundle=Array.isArray(stamp);
  if(!keyParts(name)||bundle&&(raw.v!==2||!owns(stamp,0)||!owns(stamp,1)||
    !(stamp.length===2&&CADENCES.includes(stamp[1])||abandonedCooldown(stamp)&&integer(stamp[1],1,604800)))||
    !integer(cooldownAt(stamp),1))bad();
 }
 return copy(raw);
}
function reserved(raw){return Object.values(read(raw).held).reduce((sum,row)=>sum+row.gold,0);}
// A commission's pay is new gold, never the trader's (#6180, Patrick, 16 Nov
// 2026: "no dont make it come out of the purse", "othwerwise the economy would
// have like 0 gold people only start with 40"), so work taken holds none of
// the purse back and the whole purse is the trader's to trade with.
function spendable(state) {
 reserved(state.commissions);
 if(!integer(state.purse,0,MAX_GOLD))throw Error('The merchant purse cannot be verified.');
 return state.purse;
}
function openCount(states,human) {
 const who=owner(human);if(!who)throw Error('Commission owner cannot be verified.');
 return states.reduce((sum,state)=>{if(state===null)return sum;spendable(state);return sum+Object.values(read(state.commissions).held).filter(row=>row.owner===who).length;},0);
}
function prepare(raw,at) {
 if(!integer(at,1))throw Error('Commission time cannot be verified.');
 const next=read(raw);
 for(const name of Object.keys(next.cool))if(at-cooldownAt(next.cool[name])>=cooldownWait(next.cool[name]))delete next.cool[name];
 return next;
}
function reserve(raw,human,id,terms,at) {
 const next=prepare(raw,at),name=key(human,id);
 if(!name)return {ok:false,why:'session'};
 const bundle=terms&&owns(terms,'goods');
 if(!terms||typeof terms.hash!=='string'||!/^[0-9a-f]{64}$/.test(terms.hash)||
   (bundle?!goods(terms.goods)||!CADENCES.includes(terms.hours):!item(terms.item)||terms.hours!==undefined||
    !integer(terms.unit,0,MAX_GOLD)||!integer(terms.count,1,100000)||!integer(terms.unit*terms.count,0,MAX_GOLD)))return {ok:false,why:'price'};
 const gold=bundle?terms.goods.reduce((sum,row)=>sum+row.count*row.unit,0):terms.unit*terms.count;
 if(owns(next.held,name))return {ok:false,why:'open'};
 if(owns(next.cool,name))return {ok:false,why:'cooldown',waitMinutes:Math.ceil((cooldownWait(next.cool[name])-at+cooldownAt(next.cool[name]))/60000)};
 if(Object.keys(next.held).length>=MAX_HELD||Object.keys(next.cool).length+Object.keys(next.held).length>=MAX_COOL)return {ok:false,why:'capacity'};
 if(next.serial===Number.MAX_SAFE_INTEGER)return {ok:false,why:'counter'};
 const token=++next.serial;
 if(bundle){next.v=2;next.held[name]={token,owner:owner(human),job:id,hash:terms.hash,goods:copy(terms.goods),hours:terms.hours,gold,at};}
 else next.held[name]={token,owner:owner(human),job:id,hash:terms.hash,item:copy(terms.item),count:terms.count,unit:terms.unit,gold,at};
 read(next);
 return {ok:true,next,token};
}
function close(raw,human,id,token,at,pay,leaveSeconds=0) {
 if(!integer(leaveSeconds,0,604800))return {ok:false,why:'request'};
 const next=prepare(raw,at),name=key(human,id),row=name&&next.held[name];
 if(!row||!integer(token,1)||row.token!==token)return {ok:false,why:'session'};
 if(at<row.at)return {ok:false,why:'time'};
 if(pay&&Object.keys(next.cool).length>=MAX_COOL)return {ok:false,why:'capacity'};
 delete next.held[name];
 if(pay)next.cool[name]=owns(row,'goods')?[at,row.hours]:at;
 else if(leaveSeconds){next.v=2;next.cool[name]=[at,leaveSeconds,'left'];}
 return {ok:true,next,gold:pay?row.gold:0,terms:row};
}
module.exports={WAIT,MAX_HELD,MAX_COOL,formIdOf,isFormId,ownerString,empty,read,owner,key,reserved,spendable,openCount,reserve,cooldownAt,cooldownWait,abandonedCooldown,
 cancel:(raw,human,id,token,at,leaveSeconds)=>close(raw,human,id,token,at,false,leaveSeconds),
 finish:(raw,human,id,token,at)=>close(raw,human,id,token,at,true)};
return module.exports;})();
const MERCHANT_SETTLEMENT = (function () { const module = {exports:{}};
'use strict';

var MAX_PENDING = 25;
var MAX_INVENTORY_BYTES = 128 * 1024;
var MAX_INTENT_BYTES = 512 * 1024;
var MAX_COUNT = 2147483647;
var COMMISSION_STATE=typeof MERCHANT_COMMISSION_STATE!=='undefined'?MERCHANT_COMMISSION_STATE:require('./merchant-commission-state');
function copy(value) { return JSON.parse(JSON.stringify(value)); }
function equal(a, b) { return JSON.stringify(a) === JSON.stringify(b); }
function merchantSnapshot(value, compact, extended) {
  if(!value || typeof value!=='object' || Array.isArray(value)) throw new Error('Pending merchant snapshot cannot be verified.');
  var supply=value.supply===undefined ? {} : value.supply;
  if(!supply || typeof supply!=='object' || Array.isArray(supply) ||
      (!compact || value.purse!==undefined || value.stock!==undefined) &&
      (!Number.isInteger(value.purse) || value.purse<0 || value.purse>MAX_COUNT || !Array.isArray(value.stock) ||
        !value.stock.every(function(row) {return row && Number.isInteger(row.baseId) && row.baseId>0 && row.baseId<=0xffffffff &&
          row.baseId!==15 && Number.isInteger(row.count) && row.count>0 && row.count<=MAX_COUNT;})))
    throw new Error('Pending merchant snapshot cannot be verified.');
  var snapshot={purse:value.purse,stock:value.stock,supply:supply};
  if(extended) {
    snapshot.commissions=COMMISSION_STATE.read(value.commissions);
    if(!compact)COMMISSION_STATE.spendable(snapshot);
  }
  return snapshot;
}
function hasCommissions(pending) {return pending.version===4 || pending.version===6;}
function recordsSale(pending) {return pending.version===5 || pending.version===6;}
function pendingSnapshot(pending,value,compact) {return merchantSnapshot(value,compact,hasCommissions(pending));}
// A refusal is a sentence written for the person trading, and the panel says
// it as it is (#4781). Every other error is the server's own: it is logged
// with its cause, and the person reads one plain sentence instead.
function refusal(text) {
  var error = new Error(text);
  error.refusal = true;
  return error;
}
function bounded(value, limit) {
  if (Buffer.byteLength(JSON.stringify(value), 'utf8') > limit) throw refusal('The trade is too large.');
  return value;
}
function inventory(value) {
  if (!value || !Array.isArray(value.entries) || Object.keys(value).length !== 1) throw new Error('Inventory cannot be verified.');
  var total=0;
  value.entries.forEach(function (row) {
    if (!row || !Number.isInteger(row.baseId) || row.baseId <= 0 || row.baseId > 0xffffffff ||
        !Number.isInteger(row.count) || row.count <= 0 || row.count > MAX_COUNT) throw new Error('Inventory cannot be verified.');
    total+=row.count;
    if(total>0xffffffff) throw new Error('Inventory total is too large.');
  });
  return bounded(copy(value), MAX_INVENTORY_BYTES);
}
function metadataKey(entry) {
  var out = {};
  Object.keys(entry).sort().forEach(function (key) { if (key !== 'count') out[key] = entry[key]; });
  return JSON.stringify(out);
}
function addEntries(snapshot, entries) {
  var next = inventory(snapshot);
  inventory({entries:entries}).entries.forEach(function (entry) {
    var key = metadataKey(entry);
    var held = next.entries.find(function (row) { return metadataKey(row) === key; });
    if (held) {
      if (held.count + entry.count > MAX_COUNT) throw refusal('Inventory count is too large.');
      held.count += entry.count;
    } else next.entries.push(copy(entry));
  });
  return inventory(next);
}
/*
  A TRADER'S GOODS ARE THE PLAIN PIECE (#4721). A price book prices a record:
  "Iron Sword" is one sound, ordinary iron sword. An entry carries whatever
  else the engine keeps beside its base and count (Inventory.h in the fork):
  a name, which is where a piece's condition, its quality tier and a maker's
  mark are written ("Iron Sword (Masterwork) (85%)", the durability and bench
  blocks), an enchantment and its charge, a temper, a soul, a poison, and
  whether it is worn. An entry with any of those is a different piece from
  the one the book prices, so a trader neither takes it nor shelves it, and
  the shelf only ever holds plain pieces. worn and wornLeft are false on a
  piece that was worn once and taken off (Entry::SetWorn), and that piece is
  plain; true is a piece on the body, which stays on it.

  ONE NAME IS NOT ANOTHER PIECE: food's days left (#8118). The spoilage
  block writes how fresh food is on its name ("Venison (2 days left)",
  "Venison (salted)"), and that freshness is meant to travel onto the shelf,
  age there and reach the buyer, who reads it before they pay. It says when
  the piece goes off, not what it is worth. freshName, when given, is that
  block's own test of a name it wrote (spoilage ownName); such a name leaves
  the piece plain. Any other name is a different piece.
*/
function plainPiece(entry, freshName) {
  if (!entry || typeof entry !== 'object') return false;
  return Object.keys(entry).every(function (key) {
    if (key === 'baseId' || key === 'count') return true;
    if (key === 'worn' || key === 'wornLeft') return entry[key] === false;
    if (key === 'name') return typeof freshName === 'function' && freshName(entry) === true;
    return false;
  });
}
// skip, when given, names entries that are not the plain item even though
// they are on its record (a hair dye on the Bowl, #2675): they are never taken.
// baseDish groups Cook variants with the original dish for settlement while
// keeping the actual item record in the debit and the transfer.
function takeEntries(snapshot, baseId, count, skip, baseDish) {
  var next = inventory(snapshot), taken = [], left = count;
  for (var i = 0; i < next.entries.length && left > 0; i++) {
    var row = next.entries[i];
    if (row.baseId !== baseId && (!baseDish || baseDish(row.baseId) !== baseId)) continue;
    if (typeof skip === 'function' && skip(row)) continue;
    var n = Math.min(left, row.count);
    taken.push(Object.assign({}, copy(row), {count:n}));
    row.count -= n; left -= n;
  }
  if (left) throw refusal('You are not carrying that.');
  next.entries = next.entries.filter(function (row) { return row.count > 0; });
  return {inventory:inventory(next), entries:taken};
}
function receiptAt(human, sequence) {
  return JSON.stringify({actor:human.desc, profile:human.profileId, sequence:sequence});
}
function sequenceOf(receipt, human) {
  var doc = JSON.parse(receipt);
  if (doc === null) return 0;
  if (!doc || Object.keys(doc).length !== 3 || doc.actor !== human.desc || doc.profile !== human.profileId ||
      !Number.isSafeInteger(doc.sequence) || doc.sequence < 1) throw new Error('Inventory receipt cannot be verified.');
  return doc.sequence;
}

function canonical(value) {
  if(Array.isArray(value)) return value.map(canonical);
  if(value && typeof value==='object') {
    var out=Object.create(null);
    Object.keys(value).sort().forEach(function(key) {out[key]=canonical(value[key]);});
    return out;
  }
  return value;
}
function digest(value) {return require('crypto').createHash('sha256').update(JSON.stringify(canonical(value))).digest('hex');}
function rows(snapshot) {return inventory(snapshot).entries.map(function(entry) {return {entry:entry,label:''};});}
function stockRows(stock) {
  var out=stock.map(function(row) {
    if(row.baseId===15) throw new Error('Merchant stock cannot be verified.');
    if(typeof row.name!=='string' || !row.name) throw new Error('Merchant stock cannot be verified.');
    var entry=row.entry===undefined ? {baseId:row.baseId,count:row.count} : row.entry;
    if(!entry || entry.baseId!==row.baseId || entry.count!==row.count) throw new Error('Merchant stock cannot be verified.');
    return {entry:copy(entry),label:row.name};
  });
  inventory({entries:out.map(function(row) {return row.entry;})});
  return out;
}
function bag(items, labelled) {
  var result=new Map();
  items.forEach(function(row) {
    var metadata=copy(row.entry);delete metadata.count;
    var key=JSON.stringify([labelled?row.label:'',canonical(metadata)]),held=result.get(key);
    if(held) held.count+=row.entry.count;
    else result.set(key,{entry:row.entry,label:row.label,count:row.entry.count});
  });
  return result;
}
function difference(before, after, labelled) {
  var old=bag(before,labelled), next=bag(after,labelled), result=[];
  next.forEach(function(row,key) {
    if(!old.has(key) || old.get(key).count<row.count) throw new Error('Merchant transfer does not conserve inventory.');
  });
  old.forEach(function(row,key) {
    var count=row.count-(next.has(key)?next.get(key).count:0);
    if(count) result.push({entry:Object.assign({},copy(row.entry),{count:count}),label:row.label});
  });
  return result;
}
function goodsDigest(items) {
  return digest(Array.from(bag(items,false),function(pair) {return [pair[0],pair[1].count];}).sort(function(a,b) {return a[0]<b[0]?-1:a[0]>b[0]?1:0;}));
}
function goldCount(items) {
  var total=0;
  items.forEach(function(row) {
    if(row.entry.baseId!==15) throw new Error('Merchant gold cannot be verified.');
    total+=row.entry.count;
  });
  if(total>MAX_COUNT) throw new Error('Merchant gold cannot be verified.');
  return total;
}

// Native receipt writes are atomic with the human inventory. Ledger writes are
// synchronous durable replacements. Neither is inferred from elapsed time.
function createSettlement(deps) {
  var purses = deps.purses, transfer = deps.transfer, world = deps.world;
  var now = deps.now || function () { return Date.now(); };
  var active = true, cursor = 0, busy = false;
  var errors = new Map();
  /*
    The hashes a pending transfer's terms keep are over its pieces by plugin
    (#6245), so terms saved under one load order still hold under another,
    once the ledger has given the pieces back in this one's ids.
    deps.stableForm is the gamemode's packIds out. Terms saved before that
    hashed the ids of the load order they were saved in, and hold while it
    is the same one.
  */
  function hashesOver(form) {
    return {digest:function(value) {return digest(form(value));},goods:function(items) {return goodsDigest(form(items));}};
  }
  var keptHashes=hashesOver(typeof deps.stableForm==='function'?deps.stableForm:function(value) {return value;});
  var rawHashes=hashesOver(function(value) {return value;});
  /*
    How each transfer this instance finished ended, by its pending id, until
    the trading layer asks (#5419). A transfer finishes in a later tick, once
    the engine's save storage has acknowledged its receipts, never inside the
    begin() that armed it, so this is the only way its outcome reaches the
    person and the hold's trade count. Bounded: an outcome nobody asks for
    (a person who walked away) is let go with the oldest.
  */
  var outcomes = new Map(), MAX_OUTCOMES = 4 * MAX_PENDING;
  function finished(pendingId, how) {
    outcomes.delete(pendingId); outcomes.set(pendingId, how);
    while (outcomes.size > MAX_OUTCOMES) outcomes.delete(outcomes.keys().next().value);
    return true;
  }
  function released(id, state, pending) {
    return !!save(id, state, Object.assign({}, copy(state), {pending:null}), pending.id) && finished(pending.id, 'released');
  }
  function report(id, error) {
    var message=String(error.message || error);
    if(errors.get(id)!==message && deps.log) deps.log('merchant settlement ' + id.toString(16) + ': ' + message);
    errors.set(id,message);
  }
  function available() {
    return active && !!world && !!purses && purses.durable !== false && typeof purses.compareAndCommit === 'function' &&
      typeof purses.pendingRecords === 'function' && typeof purses.read === 'function' &&
      !!transfer && typeof transfer.validate==='function' && transfer.available();
  }
  function humanKey(human) {
    if(!human || typeof human.desc!=='string' || !Number.isSafeInteger(human.profileId) || human.profileId<=0 || human.profileId>MAX_COUNT) return '';
    // FormDesc emits local hex alone for runtime humans and hex:plugin for
    // placed forms. Compare numeric ids so leading zeros cannot split a lock;
    // a runtime human by its runtime form id, the one shape (#2870).
    var parts=/^([0-9a-f]{1,6})(?::([^:\/\\\x00-\x1f\x7f]+\.(?:esm|esp|esl)))?$/i.exec(human.desc);
    if(!parts) return '';
    if(!parts[2]) return COMMISSION_STATE.formIdOf(parts[1]) ? JSON.stringify([COMMISSION_STATE.formIdOf(parts[1]),'',human.profileId]) : '';
    return JSON.stringify([parseInt(parts[1],16),parts[2].toLowerCase(),human.profileId]);
  }
  function nativeRows(snapshot) {
    var value=inventory(snapshot);
    if(transfer.validate(value)!==true || !active) throw new Error('Native inventory cannot be verified.');
    return rows(value);
  }
  function compact(pending) {
    return pending.phase==='credit' && pending.expected===undefined && pending.debit===undefined &&
      pending.previous && pending.previous.purse===undefined && pending.previous.stock===undefined;
  }
  // A supply wait names its character by runtime form id (#2870).
  function supplier(owner,human) {
    var id=COMMISSION_STATE.formIdOf(human && human.desc);
    return id>0 && owner[0]===id;
  }
  function supplyTransition(pending,previous,next,moved) {
    if(pending.kind!=='supply') {
      if(!equal(canonical(previous.supply),canonical(next.supply))) throw new Error('Merchant supply cannot be verified.');
      return;
    }
    var key=changedSupplyKey(previous,next), before=copy(previous.supply), after=copy(next.supply), owner;
    if(!key) throw new Error('Merchant supply cannot be verified.');
    delete before[key];delete after[key];
    if(!equal(canonical(before),canonical(after))) throw new Error('Merchant supply cannot be verified.');
    try {owner=JSON.parse(key);} catch(error) {owner=null;}
    if(!Array.isArray(owner) || owner.length!==3 || !supplier(owner,pending.human) || owner[1]!==pending.human.profileId ||
        typeof owner[2]!=='string' || !owner[2] || owner[2]!==owner[2].toLowerCase()) throw new Error('Merchant supply owner cannot be verified.');
    if(moved) {
      var labels=Array.from(new Set(moved.map(function(row) {return row.label;})));
      if(labels.length!==1 || owner[2]!==labels[0].toLowerCase()) throw new Error('Merchant supply owner cannot be verified.');
    }
  }
  /*
    THE HOLD'S TAX ON A SALE to a trader (Patrick, U14): the part of the
    price that goes to the hold's court instead of the person. pending.tax is
    { hold, gold }, and what the trader pays is always the credit and the tax
    together. The court is given it as the trade completes, by the trade's
    own id, before the trade is let go: a stop between the two gives it once.
  */
  function taxOf(pending) {
    var tax=pending.tax;
    if(tax===undefined) return 0;
    if(!tax || Object.keys(tax).length!==2 || typeof tax.hold!=='string' || !tax.hold || !Number.isSafeInteger(tax.gold) || tax.gold<1 ||
        tax.gold>MAX_COUNT || pending.kind!=='sell'&&pending.kind!=='supply') throw new Error('Merchant tax cannot be verified.');
    return tax.gold;
  }
  function conservation(pending) {
    bounded(pending,MAX_INTENT_BYTES);
    var credit=nativeRows({entries:pending.credit}), next=pendingSnapshot(pending,pending.next);
    stockRows(next.stock);
    if(pending.creditAttempt!==undefined) {
      nativeRows(pending.creditAttempt.expected);nativeRows(pending.creditAttempt.replacement);
      if(!equal(pending.creditAttempt.replacement,addEntries(pending.creditAttempt.expected,pending.credit)))
        throw new Error('Merchant recovery inventory cannot be verified.');
    }
    var isCompact=compact(pending), previous=pendingSnapshot(pending,pending.previous,isCompact);
    supplyTransition(pending,previous,next);
    if(isCompact) {
      if(pending.kind==='buy') {
        if(!credit.length || credit.some(function(row) {return row.entry.baseId===15;})) throw new Error('Merchant goods cannot be verified.');
      } else goldCount(credit);
      var terms=pending.terms;
      var tracked=recordsSale(pending), extended=hasCommissions(pending);
      if(!terms || terms.version!==(extended?2:1)+(tracked?2:0) || terms.kind!==pending.kind || Object.keys(terms).length!==(extended?8:7)+(tracked?2:0) ||
          !Number.isInteger(terms.gold) || terms.gold<0 || terms.gold>MAX_COUNT ||
          ![terms.goods,terms.credit,terms.next,terms.previousSupply].every(function(hash) {return typeof hash==='string' && /^[0-9a-f]{64}$/.test(hash);}))
        throw new Error('Merchant compact terms cannot be verified.');
      if((pending.kind==='fund'||pending.kind==='restock')&&credit.length!==0)throw new Error('Merchant contribution cannot return payment.');
      if(tracked && (!Number.isSafeInteger(terms.units) || terms.units<1 ||
          terms.saleProof!==digest([terms.goods,terms.units,terms.gold])))
        throw new Error('Merchant sale terms cannot be verified.');
      var held=function(h) {
        return terms.credit===h.goods(credit) && terms.next===h.digest(next) && terms.previousSupply===h.digest(previous.supply) &&
          (pending.kind==='buy'?terms.goods===h.goods(credit):pending.kind==='fund'?terms.gold>0&&credit.length===0&&terms.goods===h.goods([]):terms.gold===goldCount(credit)+taxOf(pending));
      };
      var by=held(keptHashes)?keptHashes:held(rawHashes)?rawHashes:null;
      if(!by) throw new Error('Merchant compact terms cannot be verified.');
      if(hasCommissions(pending)) {
        if(terms.previousCommissions!==by.digest(previous.commissions))throw new Error('Commission terms cannot be verified.');
        commissionTransition(pending,previous,next,null,terms.gold);
      }
      return terms;
    }
    // A saved full transfer must still fit its eventual native replacement.
    nativeRows(addEntries(pending.debit,pending.credit));
    var removed=difference(nativeRows(pending.expected),nativeRows(pending.debit),false);
    var moved=pending.kind==='buy'?difference(stockRows(previous.stock),stockRows(next.stock),true):
      difference(stockRows(next.stock),stockRows(previous.stock),true);
    if(pending.kind!=='fund'&&(!moved.length || moved.some(function(row) {return row.entry.baseId===15;}))) throw new Error('Merchant goods cannot be verified.');
    // A commission's pay is new gold (#6180): the trader's purse stays as it
    // was, and the person is paid the promise's gold.
    var gold=pending.kind==='buy'||pending.kind==='fund'?next.purse-previous.purse:pending.kind==='commission'?goldCount(credit):previous.purse-next.purse;
    if(pending.kind==='commission'&&next.purse!==previous.purse)
      throw new Error('Merchant transfer does not conserve goods and gold.');
    if(pending.kind==='fund'){
      if(gold<=0||gold>MAX_COUNT||moved.length||credit.length||goldCount(removed)!==gold)throw new Error('Merchant funding does not conserve gold.');
    }else if((pending.kind==='restock'&&(gold!==0||credit.length!==0))||gold<0 || gold>MAX_COUNT || (pending.kind==='buy'?
      goldCount(removed)!==gold || goodsDigest(credit)!==goodsDigest(moved):
      removed.some(function(row) {return row.entry.baseId===15;}) || goodsDigest(removed)!==goodsDigest(moved) || goldCount(credit)+taxOf(pending)!==gold))
      throw new Error('Merchant transfer does not conserve goods and gold.');
    supplyTransition(pending,previous,next,moved);
    if(hasCommissions(pending))commissionTransition(pending,previous,next,moved,gold);
    var summaryBy=function(h) {
      var tracked=recordsSale(pending);
      var summary={version:(hasCommissions(pending)?2:1)+(tracked?2:0),kind:pending.kind,gold:gold,goods:h.goods(moved),credit:h.goods(credit),next:h.digest(next),previousSupply:h.digest(previous.supply)};
      if(hasCommissions(pending))summary.previousCommissions=h.digest(previous.commissions);
      if(tracked) {
        summary.units=moved.reduce(function(total,row){return total+row.entry.count;},0);
        if(!Number.isSafeInteger(summary.units) || summary.units<1)throw new Error('Merchant sale count cannot be verified.');
        summary.saleProof=digest([summary.goods,summary.units,gold]);
      }
      return summary;
    };
    var summary=summaryBy(keptHashes);
    if(pending.terms!==undefined && !equal(canonical(pending.terms),canonical(summary)) &&
        !equal(canonical(pending.terms),canonical(summaryBy(rawHashes)))) throw new Error('Merchant terms cannot be verified.');
    return summary;
  }
  function commissionTransition(pending,previous,next,moved,gold) {
    if(pending.kind!=='commission') {
      if(!equal(canonical(previous.commissions),canonical(next.commissions)))throw new Error('Commission promises cannot change in an ordinary trade.');
      if(previous.purse!==undefined&&pending.kind!=='buy'&&pending.kind!=='fund'&&gold>COMMISSION_STATE.spendable(previous))
        throw new Error('The merchant gold is reserved for commissions.');
      return;
    }
    var removed=Object.keys(previous.commissions.held).filter(function(key){return !Object.prototype.hasOwnProperty.call(next.commissions.held,key);});
    if(removed.length!==1)throw new Error('Commission completion must release exactly one promise.');
    var key=removed[0],row=previous.commissions.held[key],at=COMMISSION_STATE.cooldownAt(next.commissions.cool[key]);
    if(COMMISSION_STATE.key(pending.human,row.job)!==key||!Number.isSafeInteger(at)||at<row.at||gold!==row.gold)
      throw new Error('Commission owner or payment cannot be verified.');
    var finished=COMMISSION_STATE.finish(previous.commissions,pending.human,row.job,row.token,at);
    if(!finished.ok||!equal(canonical(finished.next),canonical(next.commissions)))throw new Error('Commission promise transition cannot be verified.');
    if(moved) {
      var promised=row.goods||[{item:row.item,count:row.count,unit:row.unit}],totals=new Map();
      moved.forEach(function(item){
        var good=promised.find(function(good){return item.entry.baseId===good.item.baseId&&item.label===good.item.name;});
        if(!good)throw new Error('Commission goods cannot be verified.');
        totals.set(item.entry.baseId,(totals.get(item.entry.baseId)||0)+item.entry.count);
      });
      if(promised.some(function(good){return totals.get(good.item.baseId)!==good.count;}))throw new Error('Commission goods cannot be verified.');
    }
  }
  function records() {
    try {
      var all=purses.pendingRecords(), merchants=new Set(), references=new Set(), transactions=new Set(), humans=new Set(), receipts=new Set();
      if(!Array.isArray(all) || all.length>MAX_PENDING) throw new Error('Pending merchant records cannot be verified.');
      all.forEach(function(record) {
        var state=record && record.state, pending=state && state.pending;
        // After a plugin leaves, its retired trader has only the original
        // ledger key. Only the purse service can attest that exact key.
        var id=record && record.merchantId;
        var known=Number.isInteger(id) && id>0 && id<=0xffffffff ||
          typeof id==='string' && id===record.reference && typeof purses.isLedgerOnly==='function' && purses.isLedgerOnly(id)===true;
        if(!known || !state || record.reference!==state.reference || !valid(pending,state))
          throw new Error('Pending merchant records cannot be verified.');
        if(!hasCommissions(pending)&&state.commissions!==undefined)throw new Error('A transfer without commission terms cannot own commission promises.');
        var previous=pendingSnapshot(pending,pending.previous,pending.phase==='credit'), next=pendingSnapshot(pending,pending.next);
        if(!equal(pendingSnapshot(pending,state),pending.phase==='debit'?previous:next)) throw new Error('Pending merchant records cannot be verified.');
        conservation(pending);
        [[merchants,record.merchantId],[references,record.reference],[transactions,pending.id],[humans,humanKey(pending.human)],
          [receipts,pending.debitReceipt],[receipts,pending.finalReceipt]].forEach(function(pair) {
          if(pair[0].has(pair[1])) throw new Error('Pending merchant records cannot be verified.');
          pair[0].add(pair[1]);
        });
      });
      var latest=purses.pendingRecords();
      if(!active || !equal(all,latest)) throw new Error('Merchant settlement changed during validation.');
      return all;
    } catch(error) {active=false;throw error;}
  }
  function admitted(human, reference, reserveCapacity, recipientKey) {
    var pending = records(), key = humanKey(human);
    if (!key || reserveCapacity!==false && pending.length >= MAX_PENDING) return false;
    return pending.every(function (record) {
      var other = record.state.pending.human;
      var otherKey = humanKey(other);
      return otherKey && otherKey !== key && otherKey !== recipientKey && record.reference !== reference;
    });
  }
  function save(id, state, next, intentId, caller) {
    if (!active || intentId && (!state.pending || state.pending.id !== intentId)) return null;
    try {
      if(caller!==undefined&&purses.callerGuard!==true)throw new Error('Guarded commission writes are unavailable.');
      var committed = purses.compareAndCommit(id, state.revision || 0, next, caller);
      return active ? committed : null;
    } catch (error) {
      // The replacement may be durable even when its acknowledgement failed.
      // Only a newly loaded ledger can decide what happened.
      active = false;
      throw error;
    }
  }
  function identity(pending) {
    var id = transfer.resolve(pending.human.desc);
    if (!id) return 0;
    var human = transfer.identity(id);
    return equal(human, pending.human) ? id : 0;
  }
  function valid(pending, state) {
    return state && pending && ([3,4,5,6].indexOf(pending.version)>=0) && (!recordsSale(pending) || pending.kind==='sell') && pending.terms!==undefined && pending.world === world &&
      (pending.reserveBow===undefined || pending.reserveBow===true && pending.kind==='buy') &&
      pending.reference === state.reference && pending.base === state.base &&
      typeof pending.id === 'string' && pending.id.length>0 && humanKey(pending.human) &&
      (['buy','sell','supply','restock','fund'].indexOf(pending.kind)>=0||hasCommissions(pending)&&pending.kind==='commission') &&
      (pending.phase === 'debit' || pending.phase === 'credit') &&
      Number.isSafeInteger(pending.sequence) && pending.sequence > 0 && pending.sequence < Number.MAX_SAFE_INTEGER &&
      pending.debitReceipt === receiptAt(pending.human, pending.sequence) &&
      pending.finalReceipt === receiptAt(pending.human, pending.sequence + 1) &&
      (pending.phase==='credit' && pending.expectedReceipt===undefined && pending.expected===undefined && pending.debit===undefined &&
        pending.previous && pending.previous.purse===undefined && pending.previous.stock===undefined ||
        pending.expectedReceipt===(pending.sequence===1?'null':receiptAt(pending.human,pending.sequence-1)));
  }
  function commitMerchant(id, state) {
    var pending = state.pending;
    if (!equal(pendingSnapshot(pending,state), pendingSnapshot(pending,pending.previous))) return null;
    return save(id, state, creditState(state), pending.id);
  }
  function creditState(state) {
    var next = Object.assign({}, copy(state), pendingSnapshot(state.pending,copy(state.pending.next)));
    next.pending.phase = 'credit';
    // Saved debit is conclusive. Its original snapshots are no longer read
    // in this phase; retaining them would crowd out the recovery snapshots.
    delete next.pending.expected;
    delete next.pending.debit;
    delete next.pending.expectedReceipt;
    next.pending.previous = {supply:copy(next.pending.previous.supply || {}),
      ...(hasCommissions(state.pending)?{commissions:copy(state.pending.previous.commissions)}:{})};
    return next;
  }
  function pruneSupplyHistory(id, state, wait) {
    if (!available() || busy) return null;
    busy = true;
    try {
      records();
      var current = purses.read(id);
      if (!current || current.pending || !equal(current, state)) return null;
      try {merchantSnapshot(current,false,current.commissions!==undefined);} catch(error) {active=false;throw error;}
      var next = copy(current), changed = false, at = now();
      Object.keys(next.supply || {}).forEach(function (key) {
        var stamp = next.supply[key];
        if (Number.isSafeInteger(stamp) && stamp > 0 && at - stamp >= wait) {
          delete next.supply[key]; changed = true;
        }
      });
      return changed ? save(id, current, next) : current;
    } finally { busy = false; }
  }
  function changedSupplyKey(previous, next) {
    var before = previous.supply || {}, after = next.supply || {};
    var keys = Object.keys(after).filter(function (key) { return before[key] !== after[key]; });
    return keys.length === 1 && Number.isSafeInteger(after[keys[0]]) && after[keys[0]] > 0 ? keys[0] : null;
  }
  function complete(id, state) {
    var pending = state.pending, next = Object.assign({}, copy(state), {pending:null});
    if (pending.kind === 'supply') {
      // Completion follows the exact saved final
      // receipt. A disconnect cannot consume the six-hour window in advance.
      var key = changedSupplyKey(pending.previous, pending.next), at = now();
      if (!key || !Number.isSafeInteger(at) || at <= 0) throw new Error('Supply completion cannot be verified.');
      next.supply[key] = at;
    }
    if(pending.kind==='commission') {
      var keys=Object.keys(pending.previous.commissions.held).filter(function(key){return !Object.prototype.hasOwnProperty.call(pending.next.commissions.held,key);});
      var completedAt=now();
      if(keys.length!==1||!Number.isSafeInteger(completedAt)||completedAt<COMMISSION_STATE.cooldownAt(pending.next.commissions.cool[keys[0]]))
        throw new Error('Commission settlement time cannot be verified.');
      if(Array.isArray(next.commissions.cool[keys[0]]))next.commissions.cool[keys[0]][0]=completedAt;
      else next.commissions.cool[keys[0]]=completedAt;
    }
    if(taxOf(pending) && deps.tax.land(pending.tax.hold,pending.tax.gold,pending.id)!==true) return false;
    if(!save(id, state, next, pending.id)) return false;
    if(pending.tax) deps.tax.done(pending.id);
    return finished(pending.id, 'done');
  }
  function reconcile(id, checked) {
    if (!available()) return false;
    var state = purses.read(id), pending = state && state.pending;
    if (!valid(pending, state) || !equal(state,checked)) return false;
    var humanId = identity(pending);
    if (!active || !humanId) return false;
    var live = transfer.receipt(humanId), saved = transfer.saved(humanId);
    if (!active) return false;
    if (live === pending.finalReceipt) {
      if (pending.phase !== 'credit' || saved !== pending.finalReceipt ||
          !equal(pendingSnapshot(pending,state), pendingSnapshot(pending,pending.next))) return false;
      return complete(id, state);
    }
    if (pending.phase === 'debit') {
      if (live === pending.expectedReceipt) {
        // Replaying the identical debit is safe only against its original
        // snapshot and receipt. A refused snapshot remains reserved.
        if (!active) return false;
        if (!equal(transfer.inventory(humanId), pending.expected)) {
          // Calls are synchronous and busy fences this instance. An unchanged
          // original receipt proves this transaction never changed inventory,
          // including after restart. No original inventory restoration is needed.
          return released(id, state, pending);
        }
        if (!active) return false;
        var currentHumanId=identity(pending);
        if (!active || currentHumanId!==humanId) return false;
        if (pending.reserveBow && typeof transfer.casBowReservation !== 'function') return false;
        var changed = pending.reserveBow ? transfer.casBowReservation(humanId,pending.expected,pending.expectedReceipt,
          pending.debit,pending.sequence,pending.human,true) :
          transfer.cas(humanId, pending.expected, pending.expectedReceipt, pending.debit, pending.sequence, pending.human.profileId);
        if (!active) return false;
        live = transfer.receipt(humanId); saved = transfer.saved(humanId);
        if (changed === false && live === pending.expectedReceipt)
          return released(id, state, pending);
      }
      if (live !== pending.debitReceipt || saved !== pending.debitReceipt || !active) return false;
      state = commitMerchant(id, state);
      if (!state || !active) return false;
      pending = state.pending;
    }
    if (live !== pending.debitReceipt || saved !== pending.debitReceipt || !active) return false;
    // A pre-upgrade credit intent may still contain the saved debit snapshots.
    // Compact it durably before building or replacing a recovery attempt.
    var compact = creditState(state);
    if (!equal(compact, state)) {
      state = save(id, state, bounded(compact, MAX_INTENT_BYTES), pending.id);
      if (!state || !active) return false;
      pending = state.pending;
    }
    var current = inventory(transfer.inventory(humanId));
    if (!pending.creditAttempt || !equal(pending.creditAttempt.expected, current)) {
      var next = copy(state);
      next.pending.creditAttempt = {expected:current,replacement:addEntries(current, pending.credit)};
      if(transfer.validate(next.pending.creditAttempt.replacement)!==true) throw new Error('Native inventory validation failed.');
      state = save(id, state, bounded(next, MAX_INTENT_BYTES), pending.id);
      if (!state || !active) return false;
      pending = state.pending;
    }
    if (!active) return false;
    var currentHumanId=identity(pending);
    if (!active || currentHumanId!==humanId) return false;
    // Count only with the final credit's atomic inventory receipt. A saved
    // debit, process restart or repeated credit cannot count another sale.
    if(recordsSale(pending)) {
      if(typeof transfer.casSale!=='function')return false;
      transfer.casSale(humanId,pending.creditAttempt.expected,pending.debitReceipt,
        pending.creditAttempt.replacement,pending.sequence+1,pending.human,pending.terms);
    } else if (pending.reserveBow) {
      if (typeof transfer.casBowReservation !== 'function') return false;
      transfer.casBowReservation(humanId,pending.creditAttempt.expected,pending.debitReceipt,
        pending.creditAttempt.replacement,pending.sequence+1,pending.human,false);
    }
    else transfer.cas(humanId,pending.creditAttempt.expected,pending.debitReceipt,
      pending.creditAttempt.replacement,pending.sequence+1,pending.human.profileId);
    // A notification may throw after CAS changed inventory. The saved intent
    // and final receipt, rather than this return value, determine completion.
    if (!active || transfer.receipt(humanId) !== pending.finalReceipt || transfer.saved(humanId) !== pending.finalReceipt) return false;
    return complete(id, state);
  }
  function begin(offer) {
    if (!available() || busy) return {accepted:false,done:false,reason:'Trading is unavailable.'};
    busy = true;
    try {
      var human = transfer.identity(offer.humanId), state = purses.read(offer.merchantId);
      if (!human || human.profileId !== offer.profileId || !state || state.pending ||
          !equal(state, offer.previous) || !admitted(human, state.reference))
        return {accepted:false,done:false,reason:'A transfer is waiting.'};
      var previous;
      var extended=state.commissions!==undefined;
      var tracked=offer.kind==='sell' && typeof transfer.casSale==='function';
      var version=(extended?4:3)+(tracked?2:0);
      try {previous=merchantSnapshot(state,false,extended);merchantSnapshot(offer.next,false,extended);}
      catch(error) {active=false;throw error;}
      if (offer.kind === 'supply') {
        var key = changedSupplyKey(state, offer.next), owner;
        try { owner = JSON.parse(key); } catch (error) { owner = null; }
        if (!Array.isArray(owner) || owner.length !== 3 || !supplier(owner, human) ||
            owner[1] !== human.profileId || typeof owner[2] !== 'string' || !owner[2])
          throw new Error('Supply cooldown cannot be verified.');
      }
      var expected = inventory(transfer.inventory(offer.humanId));
      if (!equal(expected, offer.expected)) return {accepted:false,done:false,reason:'Your inventory changed. Choose the trade again.'};
      var receipt = transfer.receipt(offer.humanId), sequence = sequenceOf(receipt, human) + 1;
      if (transfer.saved(offer.humanId) !== receipt)
        return {accepted:false,done:false,reason:'Your previous inventory change is waiting on the save.'};
      if (!Number.isSafeInteger(sequence + 1)) throw new Error('Inventory receipt sequence is exhausted.');
      var pending = {version:version,id:world + ':' + state.reference + ':' + (state.revision || 0),world:world,
        reference:state.reference,base:state.base,human:human,kind:offer.kind,phase:'debit',
        previous:copy(previous),next:copy(offer.next),
        expected:expected,expectedReceipt:receipt,debit:inventory(offer.debit),credit:inventory({entries:offer.credit}).entries,
        sequence:sequence,debitReceipt:receiptAt(human,sequence),finalReceipt:receiptAt(human,sequence+1)};
      if(offer.tax) pending.tax=copy(offer.tax);
      // Use the same native validator as CAS, including its serialized-byte
      // representation. No separate JS estimate can substitute for that check.
      [expected,pending.debit,addEntries(pending.debit,pending.credit)].forEach(function (snapshot) {
        if(transfer.validate(snapshot)!==true) throw new Error('Native inventory validation failed.');
      });
      if (offer.kind==='buy' && typeof transfer.admit==='function' && typeof transfer.casBowReservation==='function') {
        if (!transfer.admit(offer.humanId,addEntries(pending.debit,pending.credit)))
          return {accepted:false,done:false,reason:'Your pack changed. Choose the trade again.'};
        pending.reserveBow=true;
      }
      pending.terms=conservation(pending);
      var armed = Object.assign({}, copy(state), {pending:pending});
      if(!valid(pending,state)) {active=false;throw new Error('Pending merchant records cannot be verified.');}
      // Either recovery inventory can reach the native/JS inventory limit.
      // Reserve both plus the JSON envelope before charging, including later
      // inventory growth. The 512 KiB intent bound stays unchanged.
      var recovery = creditState(armed);
      if (Buffer.byteLength(JSON.stringify(recovery), 'utf8') + 2 * MAX_INVENTORY_BYTES + 64 > MAX_INTENT_BYTES)
        throw refusal('The trade is too large to recover.');
      if (!save(offer.merchantId, state, bounded(armed, MAX_INTENT_BYTES),undefined,offer.caller)) return {accepted:false,done:false,reason:'The offer changed.'};
      var done = false;
      if (active) {
        try {
          var checked=records().find(function(record) {return record.merchantId===offer.merchantId;});
          done=!!checked && reconcile(offer.merchantId,checked.state);
        }
        catch (error) { report(offer.merchantId,error); if (!active) throw error; }
      }
      var after = active && purses.read(offer.merchantId);
      var cancelled = after && !after.pending && equal(pendingSnapshot(pending,after),pendingSnapshot(pending,pending.previous));
      if (done || cancelled) outcomes.delete(pending.id);
      return {accepted:!cancelled,done:done && !cancelled,id:pending.id,
        reason:cancelled ? 'Your inventory changed. Choose the trade again.' : done ? '' : 'The transfer is waiting on the save.'};
    } finally { busy = false; }
  }
  function tick() {
    if (!available() || busy) return [];
    busy = true;
    try {
      var all = records(), changed = [];
      for (var i = 0; i < Math.min(MAX_PENDING, all.length) && active; i++) {
        var record = all[(cursor + i) % all.length];
        try { if(reconcile(record.merchantId,record.state)) {changed.push(record.merchantId);errors.delete(record.merchantId);} }
        catch (error) { report(record.merchantId,error); if (!active) throw error; }
      }
      cursor = all.length ? (cursor + MAX_PENDING) % all.length : 0;
      return changed;
    } finally { busy = false; }
  }
  function inventoryMutationLease(actorId,change,recipientId) {
    if(!available() || busy)return {ok:false,why:'unavailable'};
    busy=true;
    var leased=true;
    try {
      var human=transfer.identity(actorId);
      var recipient, recipientKey;
      if (recipientId !== undefined) {
        recipient = transfer.identity(recipientId);
        recipientKey = humanKey(recipient);
        if (!recipientKey || recipientKey === humanKey(human)) return {ok:false,why:'waiting'};
      }
      if(!human || !admitted(human,'',false,recipientKey))return {ok:false,why:'waiting'};
      if(transfer.saved(actorId)!==transfer.receipt(actorId))return {ok:false,why:'waiting'};
      if(recipient && transfer.saved(recipientId)!==transfer.receipt(recipientId))return {ok:false,why:'waiting'};
      if(!active)return {ok:false,why:'unavailable'};
      var alive = function(){return active && leased;};
      var result = recipient ? change(human,alive,recipient) : change(human,alive);
      // Unknown receipts revoke all writers until a reload reads durable state.
      if(result && result.uncertain)active=false;
      return result;
    } finally {leased=false;busy=false;}
  }
  function withInventoryMutation(actorId,change) {
    return inventoryMutationLease(actorId,change);
  }
  // A saved receipt alone does not prove that the next sequence is free.
  // Hold both identities against the same pending-record check and lease.
  function withPairedInventoryMutation(actorId,recipientId,change) {
    if (!Number.isInteger(recipientId) || recipientId <= 0 || recipientId > 0xffffffff || recipientId === actorId)
      return {ok:false,why:'unavailable'};
    return inventoryMutationLease(actorId,change,recipientId);
  }
  function canInventoryMutation(actorId) {
    if(!available() || busy)return false;
    busy=true;
    try {
      var human=transfer.identity(actorId);
      return !!human && admitted(human,'',false) && transfer.saved(actorId)===transfer.receipt(actorId) && active;
    } finally {busy=false;}
  }
  function changeCommissions(id,state,next,human,caller,action) {
    if(!available()||busy||purses.callerGuard!==true||typeof caller!=='function')return null;
    busy=true;
    try {
      if(!humanKey(human)||!admitted(human,state.reference,false))return null;
      var current=purses.read(id);
      if(!current||current.pending||!equal(current,state)||
        !equal(merchantSnapshot(state),merchantSnapshot(next)))return null;
      COMMISSION_STATE.spendable(state);COMMISSION_STATE.spendable(next);
      var prior=copy(state),replacement=copy(next);
      delete prior.commissions;delete replacement.commissions;
      if(!equal(canonical(prior),canonical(replacement))||!action||!['reserve','cancel'].includes(action.kind)||
        !Number.isSafeInteger(action.at)||action.at<=0||action.at>now())throw new Error('Commission metadata action cannot be verified.');
      var changed=action.kind==='reserve'?
        COMMISSION_STATE.reserve(state.commissions,human,action.job,action.terms,action.at):
        COMMISSION_STATE.cancel(state.commissions,human,action.job,action.token,action.at,action.leaveSeconds);
      if(!changed.ok||!equal(canonical(changed.next),canonical(next.commissions)))
        throw new Error('Commission metadata transition cannot be verified.');
      return save(id,state,next,undefined,caller);
    } finally {busy=false;}
  }
  // A finished transfer's outcome, 'done' or 'released', once; null while it waits or when it is not known.
  function outcome(pendingId) {
    if (!outcomes.has(pendingId)) return null;
    var how = outcomes.get(pendingId); outcomes.delete(pendingId);
    return how;
  }
  return {begin:begin,tick:tick,outcome:outcome,available:available,changeCommissions:changeCommissions,pruneSupplyHistory:pruneSupplyHistory,
    withInventoryMutation:withInventoryMutation,withPairedInventoryMutation:withPairedInventoryMutation,
    canInventoryMutation:canInventoryMutation,shutdown:function () { active=false; },
    // True once the settlement has failed closed or been shut down: it never
    // trades again in this run (#4781).
    stopped:function () { return !active; }};
}

module.exports = {createSettlement:createSettlement,stockRows:stockRows,inventory:inventory,takeEntries:takeEntries,
  addEntries:addEntries,metadataKey:metadataKey,plainPiece:plainPiece,refusal:refusal,MAX_PENDING:MAX_PENDING};
return module.exports;})();
const MERCHANT_COMMISSIONS = (function () { const module = {exports:{}};
'use strict';
const STATE=typeof MERCHANT_COMMISSION_STATE!=='undefined'?MERCHANT_COMMISSION_STATE:require('./merchant-commission-state');
const INVENTORY=typeof MERCHANT_SETTLEMENT!=='undefined'?MERCHANT_SETTLEMENT:require('./merchant-settlement');
const copy=value=>JSON.parse(JSON.stringify(value));
const hash=value=>require('node:crypto').createHash('sha256').update(JSON.stringify(value)).digest('hex');
// A published job's definition is immutable: accepted jobs are bound to its
// hash. The world began again at the wipe of 29 November 2026, so a job is
// published or gone, and none is kept only to finish old promises (#7488).
const publication=Object.freeze({
 'q-whiterun-smith-straps':'8f03bdc903aaf1e37727f54a3e49bfdea5a2b817bc7534ba0111c88d25502734',
 'q-rift-woodworker-hunt-arrows':'84b31663cd265c9b26068ff7343622f04b332ddce394e58b52a55b0b6cbb3a89',
 'q-falkreath-tailor-mourning-threads':'82e482f5a894a0051905ae7ffea42aa91cc419e2559afe1dde95c070b91f78f3',
 'q-haafingar-cook-dock-supper':'cfd57250d82ce20c23fa8db5c802509e103d6dd8c0e0a55654b1ed4da12c8a11',
 'q-hjaalmarch-alchemist-marsh-poultices':'5b8b08e462680c7249f9359498a84f1e1ccbc7ff30020ed1d15fbdd204703652',
 'q-whiterun-smith-spare-pick':'df7c54b9f75be97be6c525080c59640af7448efa017dc9d3ed0c7d5c649f00b0',
 'q-rift-woodworker-spare-pole':'5c443c243872afe4c5068bc66345def10fc3efdb3c4bb8291a4bc2222c1f2e74',
 'q-falkreath-tailor-trail-boot-pair':'2e097c719e056c4c5861430d3a09f8d0189e548a49408c95bc8f4a824d34b3aa',
 'q-haafingar-cook-field-soup':'7f3e208a1bf02b1e44e007a77e18baa712e74a70c12c06efeea716f6af0210ac',
 'q-hjaalmarch-alchemist-cotton-dressings':'7dd3a8f94cecd900b4211180e69ed764bd684b32512d1d262ae97feb972b78a9',
 'q-whiterun-smith-ebony-seam-account':'bfc14b9525630059387b443a44312745c3cd42964920e1e00da8f76e395265a1',
 'q-whiterun-woodworker-outfitter-reserve':'194eefb930b53d316435bef423d346bc41b59067fb9a852d98e261ebb1cb0396',
 'q-whiterun-tailor-winter-vestments':'68f0406f1fe3db80d3b820d13413c0419a960da038eef3a54ac103091d9af2e0',
 'q-whiterun-enchanter-ward-demonstration':'8f19b0da990fc2102dd312016717dc92a48f23d6bcfdec622aaf3adc621d169e',
 'q-whiterun-cook-mammoth-supper':'d8731860a77c3864c7b01ab6fa45c5311e0dfc1b68e8fbfec91e7b2b34fab5d4',
 'q-whiterun-alchemist-ash-expedition':'75d2ee9fbfc5902fe6b9d200feeb7ede1b0773d57c1dbad4e6b14db5b11479df',
 'q-whiterun-alchemist-travelling-case':'7131990508cefa6f7c7601227b888ed4f4c70c28990dda2a863b37436760a9da',
 'q-whiterun-enchanter-commission-rack':'531aabc2aaf3355f9867da014fb417e68b0a6171df577e82d7b39b61c5713787',
 'q-whiterun-smith-steel-blade-set':'b40b831c7c694b54bc1ae5d771e78136855044c542e78c02b492d0232970a43c',
 'q-whiterun-smith-glass-defence':'73dfbb47e450f923db0f711e78948c1130462184d24e9e5a2cd5a995395ba9b9',
 'q-whiterun-woodworker-first-water-kit':'853bb28de7faec0ea0bdf90055369f01567e22b984055c9c835994db1c38ed06',
 'q-whiterun-woodworker-orcish-bow-kit':'7bdfd4fe29bd068d09aca13dddb8622317c7dda4d7410a07876a0bce1799d72c',
 'q-whiterun-woodworker-briquette-tools':'40fc07a8bd93a29fdaabc2cbbeb9fc97ac872cf2cafdbd8dfbe61341575c3507',
 'q-whiterun-tailor-hunt-feast-ribbons':'ebc1fece8c87c358e29c25945d428355036fd4bfe89d2c220c4f630d78b9ad89',
 'q-whiterun-tailor-outfit-trade':'bedab68b9b15561e69ffc3099dd03cacef2ddecdec350b83a9275223d185aad5',
 'q-whiterun-enchanter-glass-blade-supplies':'9b7585d22ff171b69fdd036ac4a72b191f34797d92350b77dde6c766d24eab37',
 'q-whiterun-cook-field-meal-parcel':'2ea942805da47f530b5bacfac762e1d6fa70c4c2f8d04603e0d06b266c977d79',
 'q-whiterun-cook-tomato-bread-order':'cc4f4f0682b62ef1b3029f500cf17baa8aa0fe689e93bbeaaf7e58260adcff63',
 'q-whiterun-cook-apple-dessert-order':'8abf81285bad8141f47e8908b28158537dd2856e240ba88317a541ede5411ddf',
 'q-whiterun-alchemist-lavender-cotton':'67ab5bbdfc39ab76203ab4b745ee9273277966436811ea357144d99efa1107ae',
 'q-whiterun-alchemist-fungal-collection':'5cb145a895c223d243bdb074f7ff5bd9f5704b75567358fbfab6b87105d87286',
 'q-solitude-smith-novice-pack':'5c845c98d88af98bd24360cfaefe9b469fd3c96f07a3e37141d41a5ed0dd0e92',
 'q-solitude-smith-advanced-pack':'a936b59f39e8b373ed34abfcb20f74d86be86f898499c7a58c883636ba26ff82',
 'q-solitude-smith-expert-pack':'1248dc5c9dfdc74f40b8cc5b72144a0adf9c8304d9a57fce327d3a6d348bea49',
 'q-solitude-smith-master-pack':'90dca4108c5332d094513ff4142aeacda1f24cb28855f26fe9db1672a2f939f8',
 'q-solitude-woodworker-novice-pack':'9d4be9b63ae4004de3c0e373b3c6562898a1ce3f4faf1eff27801cbcbaeb01d6',
 'q-solitude-woodworker-advanced-pack':'920736ab8d74ce19433aa144fc9694c6733a8a3a6d125459de801cccce8de364',
 'q-solitude-woodworker-expert-pack':'155a88768287200ee6206b0628b7800668ce83c45563515553dc2c054f7eabf3',
 'q-solitude-woodworker-master-pack':'8f83fbdc3657299ffdeff96b75ab28a49af9ac7fb018f224842178478a37c630',
 'q-solitude-tailor-novice-pack-trade':'7bfef26fa1acff44841e9e5dcb56eb2f87a4ee97e5960988a3568fac1c149440',
 'q-solitude-tailor-advanced-pack':'4668d12d49c3fe23dff02dd5871509c1130d2261ac98a68ce357c712e60e5b0c',
 'q-solitude-tailor-expert-pack':'b6ed92b7064633296af367d7f3b3b18036398a89e0c85628e55b86130beb98ab',
 'q-solitude-tailor-master-pack':'0afdecc7f55595ea49f377477daaad18609c84bc162d208e350332ba48d7ae85',
 'q-solitude-enchanter-novice-pack':'f176b7ab619dc5149b5348f0d355eef1b52d8b62a74a4f8e9f9e47d37c3296ec',
 'q-solitude-enchanter-advanced-steel-pack':'460ec02ba2b629d6636c4c7844e25f6e5bc8b4fcab226ca48b87e987cb9ba3c8',
 'q-solitude-enchanter-expert-pack-trade':'40c520e3c1dccb0b56fe7d261d7b80cc53d86a8f7436edefa18abde724e44595',
 'q-solitude-enchanter-master-pack':'c69f0424248733c58294f733ed2849dd04fd831ab2f58244ec28f9e86ce8138d',
 'q-solitude-cook-advanced-pack':'15da70c79cea603be1e6264e5e809f1a0967a0d38d88d498d64e5ddaf5abf673',
 'q-solitude-cook-expert-pack':'d57361b182bfdcf7a8f577b608bd51f5a1c71b52594498feccd964d204d98721',
 'q-solitude-cook-master-pack':'beb2981f2fd053f1250633a14a55ddc970f788ac897f593670f233059d5ea180',
 'q-solitude-alchemist-novice-pack':'0e786657f773931dc8d49d7b240a5f8fe987fd601c0c386caecaa968a8ea891f',
 'q-solitude-alchemist-advanced-pack':'9d46ed0efd09231f0a4fead38e11656da078d8ebad8754f666d22066b57581b6',
 'q-solitude-alchemist-expert-pack':'cf44aa9385955b4b6809f97185835bb7717629d273be43a232130459928bce3b',
 'q-solitude-alchemist-master-pack':'589efdf2e21ec37049008224363e2134ed466f5f7e813e332b14992712dc49e4',
 'q-riften-smith-novice-pack':'799e72457434b50abe416e28a426fb7d63e19959c560ba2fa03ccb68f1f595c9',
 'q-riften-smith-advanced-steel-pack':'1543178fbac7b82b1cf20c1eb3579cae294a1f69b8462b81f49e5bb30aeb90ee',
 'q-riften-smith-expert-pack':'dd9207d3b7b50638c13c2c45d0e8c9208011cc2b3af4c0001774056ddbd446e2',
 'q-riften-smith-master-pack':'960ffb77ff9876227791b587db6f244f2f3752d5bb48e83b112e4c92c69cf661',
 'q-riften-woodworker-advanced-pack':'208a10dec2a51432adf4e70e25c8ffdcb558f39a0a43961dc53075d4a7540d6f',
 'q-riften-woodworker-expert-pack':'9036cac77e35b859e311003b00ee0e0b8aa610be8e6d23396059ec7091731a9b',
 'q-riften-woodworker-master-pack':'7a0247cca69d8c7ce35c194257039ca8cf70d92b844d24544e96dc318f891fcc',
 'q-riften-tailor-novice-goods-trade':'04cc60ea54d4cb11c84868dcf65f2a74a73191fb73ad8f1aabe9459884c3c840',
 'q-riften-tailor-expert-goods':'f93c21a1cf050def9aa50445a88a2a518c6bba30f18ba07a2d1f7d76c5659ff5',
 'q-riften-tailor-master-goods':'9122c615142e532e4ac92a786e561256685b818c6e1b569b0c20d30a7d1e4bdc',
 'q-riften-enchanter-novice-pack-trade':'d28066c7ec8bd388a07dd5d79bd13fce43e8ed83f2e750d6f58cd122a0d33129',
 'q-riften-enchanter-advanced-pack':'b94f4b366d32f2ff6cb95eeb778af567220860720521cce33f17c17ae681435c',
 'q-riften-enchanter-expert-pack':'55f196282a1ab221f13e2a9777f4358814d5371804a378b0ae0c0a7f4732a10b',
 'q-riften-enchanter-master-pack':'c1b8ed16db43d1c9c7aa796f26b2bc1a79dbc9e2b35e3711d599bef0e71a4dd6',
 'q-riften-cook-novice-pack':'d90bb66057950afd79ba77824a6cb9e933ae72b24263fe4a39d786ebf9cb7a80',
 'q-riften-cook-advanced-pack':'6346f9731a7d9e3dc49c1fe0bdbb443fcdec53d915d942d5c5754de089d87fd9',
 'q-riften-cook-expert-pack':'7e1841b128b6d4f14cc27fd538e0b86ba398e5a6a91e276140f770105a5c89c9',
 'q-riften-cook-master-pack':'7c1d677c1d1664c605bb5e40a577e16aaa6cf7445a34032b22ac49ae37e5b23f',
 'q-riften-alchemist-novice-pack':'5bdc649aeb6cec286c22ed469863374eea9b5d3135167b3fd8b2cd969835f82e',
 'q-riften-alchemist-advanced-pack':'b1a253fa8eff4df4a97041190b4a05dfc9dc692f4b613214d370da09e34a471b',
 'q-riften-alchemist-expert-pack':'bcf31541dc0e5393586e8934f6c8fca374874ecaee6e19ce204a04ffb6b11649',
 'q-riften-alchemist-master-pack':'60759faaf3a87443a7b071289bccad15fb860d392f71df504b962ab6aabde682',
 'q-markarth-smith-novice-pack':'9a61399e50e2b41ea64d8ecc2b2f7a7962cb5058e3c6fb152edc89ec1ffa2074',
 'q-markarth-smith-advanced-pack':'87e8c9c30ba6f6e7e5e3b341472a2b6062da8dcfe1c666ab6181135fa2ce9adc',
 'q-markarth-smith-expert-pack':'f625fb845bdfb50dcd5165480bd62f5049b31596ef30979b5a03faa412541afd',
 'q-markarth-smith-master-pack':'f84b5743cd33a4f24e6ce925d0a5065f2331230fb812b42af01b0d383280ea8c',
 'q-markarth-woodworker-novice-pack':'4adee8f29afec5ced91698d8a736c7ca4a62f7407557e51207b8895968e0bec7',
 'q-markarth-woodworker-advanced-charcoal-pack':'39ce8ae0fa449638336019d396a4abda6bea8aa648d4626ee521ac85fe0659db',
 'q-markarth-woodworker-expert-pack':'a00d99102b22ff71a16b55967735497c5c3dfa04092b9004305299d24b17a5c9',
 'q-markarth-woodworker-master-pack':'36b54aac62bbcd068f0e9b8f51e1e9737eebe30ceb8e9a75adeac4290b8e400f',
 'q-markarth-tailor-novice-pack-trade':'d10405bebb5304de43afe8cc8ca436ed73e617eb807b1bff1106275c772d06c7',
 'q-markarth-tailor-advanced-pack-trade':'4562af88a133ac0dd20922febac5d96bae27b018b2ce5fe1f003a07d01df7b27',
 'q-markarth-tailor-expert-pack-trade':'9f6c4998aa12746d11d8ec9dba1d70ee14e4ce44e40838812703fe64822aedc0',
 'q-markarth-tailor-master-pack-trade':'4c6e14133431a78c31d5a1d6a148e6c508ac230cc5b68ed316e9ad03e4c30735',
 'q-markarth-enchanter-novice-pack':'7b0e0bdd4ace558e647a4fa1e86078a58698f9c8ca4a495099ece7d9070b0973',
 'q-markarth-enchanter-advanced-pack':'944914188c3920df58f311761601348e747e40ad2f97a1c4fb63541645c722d4',
 'q-markarth-enchanter-expert-pack-trade':'a843431c36fb539d72c4b49fad6b04901dc184d2f3225c4c3d244b4903039926',
 'q-markarth-enchanter-master-pack':'db6457cdd67b6a1f586e0e38eebc6b6c6fcff389b6707b9742224b9af53a41de',
 'q-markarth-cook-novice-pack':'23eded2742c443a8c3dec9b88fc821a8d8151ee1748c578ad46257e8108a6dbd',
 'q-markarth-cook-advanced-pack':'c4bbfa633029712074f935f9a4994f5de2e8091b01245c6f5b261f0749d6835a',
 'q-markarth-cook-expert-pack':'259c1e6abf575eaf4cba4dd6482f95c3be449325044d82bcb495781f2a09f69f',
 'q-markarth-cook-master-pack':'8ba7017874e5426976a3d7cdb2d200f0a677919eabf137b232e86c59b453d051',
 'q-markarth-alchemist-novice-pack':'af65b855f47d9419336b0f750d2d8570cbd6b3b07f7f9039e8e627e5326f3b9a',
 'q-markarth-alchemist-advanced-pack':'450dee87c53791cb7f745ba6121d101a84bd9b7e758075221c3f206ba60f2019',
 'q-markarth-alchemist-expert-pack':'40f10b5af33775738e0ccd5273b070ff01d9024b10fed402c6b342b49fcf0ef5',
 'q-markarth-alchemist-master-pack':'4116e632786c0a80c5d504310dd0c9edf3d810ce11116adb698e987dec61c74e',
 'q-windhelm-smith-novice-pack':'f54a1a6a40a5cf9b1cacdb4a5574ffe2e66e8871bc214815bc2b87fd9f0614d4',
 'q-windhelm-smith-advanced-pack':'09b0c388e06431fa1a94873b15c1aa3318ab3f86bdfe29eb49c2d0f75345f990',
 'q-windhelm-smith-expert-pack':'e42626f4e0ff68665ec59564981abc69d7b920a400d3e1a7671e8ba6abc7adfa',
 'q-windhelm-smith-master-pack':'a23b21b4382aeba72e6f27faf233168aa193b74f37cb2f2730dd12b537bc5856',
 'q-windhelm-woodworker-novice-pack':'284f69019f1bc2898c37911b5c1f6185cd1f71f8ceaacae1380851cb5b4adb44',
 'q-windhelm-woodworker-advanced-pack':'bb3a9d61447c1936705ad980aca5867d18ad00d5f691f8a524a7046b2ba44f87',
 'q-windhelm-woodworker-expert-pack':'6d2ca7b00fde03f1066c89b82d2a09a39b6dde486bc4ad4f42d8b284885031f1',
 'q-windhelm-woodworker-master-pack':'2219d1443a5a77bc0259f3f31ea32542c4bf21c54af6e5ee327101ef48596a53',
 'q-windhelm-tailor-novice-pack-trade':'0bf2c8cb873b821598560b00bee30e711891466556d13c9f24b4cb89acc5e82e',
 'q-windhelm-tailor-advanced-pack-trade':'75c40ac022c00648c602b57c57e7211a7e66b4f54d00a48cd0f2f43ba5440b3b',
 'q-windhelm-tailor-expert-pack-trade':'40336faa940615e526730094f6ee9d6803a397c1779450f0bcd17ebe4f5dd31e',
 'q-windhelm-tailor-master-pack':'3045fad265b9988b7a8074ede5691d67fee37a25879717a3b3fbb373faf2c49e',
 'q-windhelm-enchanter-novice-pack':'0974a299c1c6a3afd8a1cbba2b421e06fabaf3bf7e26504bc80a930b8b8d75ef',
 'q-windhelm-enchanter-advanced-pack':'dd33c45e9a91d5fff627ff1dc7248e9d0598ae2287bd3747fcdbd22fb3ac3798',
 'q-windhelm-enchanter-expert-pack':'480cfb7dc61b298ad7cd52f7dda1217d16c10519461c861e79dc09cbfb083abd',
 'q-windhelm-enchanter-master-pack':'b572706efbd20440dcff8497231ce912878bdda96cc8104c048167330bf4aecd',
 'q-windhelm-cook-novice-pack':'dec142ea8117f8bde8e1778d7dc1d7199814f0268ba07739b1cdaa213c0a56d5',
 'q-windhelm-cook-advanced-pack':'9617382563d544bfd820c528165efb1b11f0630eb642fde80e6b1c641e890e5f',
 'q-windhelm-cook-expert-pack':'392dac8ff55ec5fa07bfef6beb4b3f2227f1a398c93964b79887530ae30256ef',
 'q-windhelm-cook-master-pack':'26b2f648905bd66bafaa77ccea260a6cea5c366e523f0c181f842fc032671685',
 'q-windhelm-alchemist-novice-pack':'2b7e8011216788ffa7d614c67d51fd279505e6ce90053c1313096592e2b850ca',
 'q-windhelm-alchemist-advanced-pack':'f060cb0f8c8fe45991cd042654f95cf8790ed5c7140f8fcc2ea7623d9b2c9199',
 'q-windhelm-alchemist-expert-pack':'35a4b3ecaa18630b3064d4c415d0fad243cfe325f9a10785ca0f9290998d5957',
 'q-windhelm-alchemist-master-pack':'341b12572448730c14ddffeb55c80076c594736ba1c88ff46f4d2021fb9918cd',
 'q-morthal-smith-novice-goods':'bc63c44c71780afc642ed8e4b6b075e6bf5482678c0b9e0e0142a7c02c86200e',
 'q-morthal-smith-advanced-goods':'1bc89603c66a9c0dc75ac345f27819f9167ecc17ef4acd15e356655b5eefe99f',
 'q-morthal-smith-expert-goods':'c0811094cccca327fc86cbc7d5138890bdb6be0fe36d49ddedfcf0eeb3d926f5',
 'q-morthal-smith-master-goods':'5a8c4bcc4c213cbfbbe1fa0059bbde36064fb06242a95fd9747a25d91240f3de',
 'q-morthal-woodworker-novice-goods':'9a85840ac4ad2231f01fdbbd306e617431458f445fda86b7a574928ff8693d9f',
 'q-morthal-woodworker-advanced-charcoal-goods':'7b378ba3f703263621072b3ed01fb2618f0f30b17dab4f51bc3b82fc28070572',
 'q-morthal-woodworker-expert-goods':'48859a90b751e0e7b4f910f1889d75a088034d9dd46e11a3360a602e6add65c3',
 'q-morthal-woodworker-master-goods':'5ba2f9fb868426c577b73813047e054880cf3b27f982661c4061bc78265626d0',
 'q-morthal-tailor-novice-goods-trade':'e4e224ce38bc4e489137d66631b1276193ed8b46034223e5b16dc13fbaf1bf19',
 'q-morthal-tailor-advanced-goods-trade':'811c2f58e636be8ec254790198469602d13112931601b0086685c6e3d1acadf9',
 'q-morthal-tailor-expert-goods-trade':'5a0b7039d896262f0ebb807386321fc9ff09f627a398cfa0e3d54406c7e8ce9c',
 'q-morthal-tailor-master-goods':'a317d925bbb613b2fe6e3f592daadf5ae71f9fe3011dc722d34ef168343b4492',
 'q-morthal-enchanter-novice-pack-trade':'49d95184d8e76fb1eaae35645b5b3553dbd9c1a7f38c4c67e34781080bfa7a19',
 'q-morthal-enchanter-advanced-pack':'8e107cf288967c7374d5a24db5e18321d371cc8f6af01b6abaefe00cf6aa9b30',
 'q-morthal-enchanter-expert-pack':'f1302d398c51cb7609cfde6e1e6d599913dd67fb2d38ec7db67286549e3dc546',
 'q-morthal-enchanter-master-pack':'d19c719f88ea1e031f2431448ab1b4430979a570f3f0b32e30eb8a22a2464329',
 'q-morthal-cook-novice-pack':'f22b8bd615df62eb56cfb00bad5b5716c7c4f8368fe280c37f91dc1d12160037',
 'q-morthal-cook-advanced-pack':'eb5ed7137c41abd158984f5611adcf3013a2da777b7bc0f1f0ddf6dd70fcc23d',
 'q-morthal-cook-expert-pack':'6f9b642bbbcdfda2840bed053d3018d97e4b9a75c8e617b5a2a870d226c86408',
 'q-morthal-cook-master-pack':'7e798ff55b389bba062bff86573c400767273465c2f98998f74b99e9005840ee',
 'q-morthal-alchemist-advanced-pack':'69c412bc597483791e7c15e4a667bc6a75111cf93e404ae086daeab9ca53473e',
 'q-morthal-alchemist-expert-pack':'e34bdd9f9a8dba2989e7d67b329739cbc853d75cc7958e296b873f93ae6e85b9',
 'q-morthal-alchemist-master-pack':'bd1c378b0c3d92ce05b0f82839a2a3fd800f9a734b620c855ba88c3ff1e3285e',
 'q-dawnstar-smith-novice-pack':'d537551b676b298ba7b5f73e727f90dc23376aa57a3ecf433d5a768d874f4973',
 'q-dawnstar-smith-advanced-pack':'44d5a595a0316707d3bae739b32616c0481752b452a8c73ae7f44ffd31563617',
 'q-dawnstar-smith-expert-pack':'fec8ff97701ee1c5ef4907b3158f505c0d67ad796d660ae46822e3689f836cc0',
 'q-dawnstar-smith-master-pack':'89dc2ec880bfba115c009ebfb2ccb1d81975ef0fdcfe6b4d45c38306ee4af04c',
 'q-dawnstar-woodworker-novice-goods':'cf01b460549b32746886b0fc69cad49cbe03f8969903f9e8082a3a6f85476d59',
 'q-dawnstar-woodworker-advanced-goods':'85aa55c785f7e0e5c7c7594158b2d320900ffb239f4af2c454ea9af0d0e26caa',
 'q-dawnstar-woodworker-expert-goods':'c92ed2e8783c43ce264cd3747ace7a9cf5d7097136cc40a8b738d6b3264de791',
 'q-dawnstar-woodworker-master-goods':'f10e8bf857decaa570a0b6ce6ec45876f51e73354ffb3b9995f046bcb83fc7e7',
 'q-dawnstar-tailor-novice-pack-trade':'b8ac62692e0875df0391386712bb59b60e19567bbb1bd539671042d3185219d7',
 'q-dawnstar-tailor-advanced-pack-trade':'6758957baf3b41a9eae896739823f766af0ecd1a2fc6609cf7f4b0e2a3f258db',
 'q-dawnstar-tailor-expert-pack-trade':'0f7d7ed4a4d48cd9e3d504f415eaac9e897657c2e372a64632c188a7819a25c1',
 'q-dawnstar-tailor-master-pack':'dd41f356b1115f862898421cb895b0083a17f34b3e2c934300cac774ec9de1fe',
 'q-dawnstar-enchanter-novice-pack':'41b7bcd55c91fea8d6f2c26e3aaeccfe19e64599f8181133c21b7883fd8df626',
 'q-dawnstar-enchanter-advanced-pack':'ca5cbfdfe7a970d95a6a00499c35490dc33c285cdf7fbc36101e58d95b8dde0c',
 'q-dawnstar-enchanter-expert-pack':'8869d552afda4fd0a3f9e44b812f9f139a788bc7969d75fed9fad511e00102a0',
 'q-dawnstar-enchanter-master-pack':'3ae01d86ce51ed193e432e71956fa199b93eb6fc738ae66090c7d65513d8ab9c',
 'q-dawnstar-cook-novice-goods':'cf72020d27255b7741d10b11e6807d952cbb0615efb586aea2c52bbd93a5007e',
 'q-dawnstar-cook-advanced-goods':'20e8d38c08a2cee476864700469bb5dcaf750cbb5cd08032a287a6aa35cf6855',
 'q-dawnstar-cook-expert-goods':'ced39016e2b1e7a51d58be990f81c13c584eba3fdf21f93dc8ae4acd0bd67a10',
 'q-dawnstar-cook-master-goods':'3991d6f0f8077beba14cc23222fee295b81c00b11903d608354354d5ac757ab6',
 'q-dawnstar-alchemist-novice-pack':'4a146556527d4c033c6220832fb018e7359e7c84d6f428c656f5f336ad8a7d91',
 'q-dawnstar-alchemist-advanced-pack':'2c6583c3dcd57093fadfeb2bb65342941f1f061b1581ae95042671f7a4395b5a',
 'q-dawnstar-alchemist-expert-pack':'3b09872853ab5fd80dec8646d929323bc4e95136a0e3f4b6aa12a3010c4e5b85',
 'q-dawnstar-alchemist-master-pack':'f924999be60e92fcbf9b560cbfa87187a209c1228f38c79e0667dddb16c73a2c',
 'q-winterhold-smith-novice-pack':'56bc0f5fb8963bf28182b26c1fb7bbd82fe7a1728539a94a9e6e10db91a62b2e',
 'q-winterhold-smith-advanced-pack':'cc4f7cf999db510c2be14272bc99487dad390ed129e0443f8b2e6a5e87c2560d',
 'q-winterhold-smith-expert-pack':'51cff239e682177b4b009cd0c5066c349115415c5428fdd1aa69e7a0081d9eb5',
 'q-winterhold-smith-master-pack':'30f6b3e7478c91f4ffeefc51ae15d1b49d664ac47fb16a85d52a3c18b7272b57',
 'q-winterhold-woodworker-novice-goods':'9ad2a9994b0855e887765cac05055f13aed4bb4a272312bba5163bbb32b85665',
 'q-winterhold-woodworker-advanced-charcoal-goods':'9de1eb26c4be65fbc84dd1fc2a38a6251653ca629492cf1444a1265ba728839f',
 'q-winterhold-woodworker-expert-goods':'529db0b11b9d082611c5669ac4ef03e324b426858a360b3bfa139295278a6ff4',
 'q-winterhold-woodworker-master-charcoal-goods':'8c06453cfc2aff8614f0cd0468d31d5de0759caa94ee74cba3ed8451dac88f4f',
 'q-winterhold-tailor-novice-pack':'189ca1ae529e0faecc4dc33d86ec35dfb65ac23db9c7900639add7f6559b1d4f',
 'q-winterhold-tailor-advanced-pack':'27dcc0d41a9bb8da724862eb9f8cee85944f04cc868e20df429c8b4091b86240',
 'q-winterhold-tailor-expert-pack-trade':'4bdf7fb3f78f0c8b30ed47d20e786a73b5dac5c56f5efc05eb8f305d8b061d30',
 'q-winterhold-tailor-master-pack':'06e29bbf62ae227975e12eea67d0847e8b8f13ef881b3415b0d6d95e753f23ac',
 'q-winterhold-enchanter-advanced-pack':'f31b32a54a98503b7215d7a95fcd16ef1d3d6e3f6ecfe6941ced6840b8a7724e',
 'q-winterhold-enchanter-expert-pack':'1520f678c4a1d36879361d1e8686a05469fb5f95da3dea1c9cf96d581fae28c4',
 'q-winterhold-enchanter-master-pack-trade':'ebd8cb9eeb224bd74501bd3e08ce056d388dc01f7f237e73ed0f15f28d14efc0',
 'q-winterhold-cook-novice-pack':'4b9231bfde8cd98aefff58a27a69b07eae2d9b59300e1dd0aa6bf2af72210d31',
 'q-winterhold-cook-advanced-pack':'6c755a1e33179b35b18130cd9346e44f368489284b31ad76a4011177e05d8de7',
 'q-winterhold-cook-expert-pack':'bf9f8b538bbbfe9b0bc559b5527dfcf7b49ea8c04667de5f828465ec1db47432',
 'q-winterhold-cook-master-pack':'21eb939d463e3b5caa9fd1037b3e2762c02b1f80e3b3a838b9ce52c8675f516a',
 'q-winterhold-alchemist-novice-pack':'d860eda885eaf8f2f6799a8c6b16e12f04735dccdbbc845f417e47dda574e40e',
 'q-winterhold-alchemist-advanced-pack':'9dbedbd355c8628954da8ba10d3dba3999537dfc3aaeee5e012e7226dcffab4d',
 'q-winterhold-alchemist-expert-pack':'0bfe057968896037345d66397f4a670455d3c46f3ae711ad42d4a7a9959b2093',
 'q-winterhold-alchemist-master-pack':'6f57b3f291d639e3be9725320258f8c21ce70791250d8f21ae16c8fdb48e6f46',
 'q-falkreath-smith-novice-pack':'e09d18416255814c47d386cb89a45cc17d5b74059515db0582d4c57e2e893148',
 'q-falkreath-smith-advanced-pack':'bb4f3a9426d042c1ef2d41a809313e01625aa9e555a09ee4ea21f8b81c9ce0dd',
 'q-falkreath-smith-expert-pack':'88384a2bb3318d18edbc9922c5d82a09226635ed8cee36062698bc1d8b5492f5',
 'q-falkreath-smith-master-pack':'8ac58960b2f4afb88a4b47c2022b53da426f584e626933e6b72f4a6c23dbc864',
 'q-falkreath-woodworker-novice-pack':'fa9cd9f6a07c3b356a5c3f7b531715d8966cdf39f9b545afabe44ace6aa310b8',
 'q-falkreath-woodworker-advanced-pack':'2c99677950972ad1e470a7b0effb8b29f31169e07b5730d817a56b4c1458d4f2',
 'q-falkreath-woodworker-expert-pack':'cf782165611d5f15ef7c0f7db10782e4320c25de430fc298308b013953a5546d',
 'q-falkreath-woodworker-master-pack':'f65dea751969a7a2b70e7a992a0dfe50aff23497bbce2a5f29f143e3237ba079',
 'q-falkreath-tailor-advanced-goods-trade':'9e6de8f911f9608d5f7cbd08771607acf9ae6b1d23a4654a979faeddb48cdea4',
 'q-falkreath-tailor-expert-goods-trade':'88024464bed1a15025f21036429a28138436cbaf0ecdf8862e60870c0d2adf6f',
 'q-falkreath-tailor-master-goods':'ea989e8a8099db53ba652e59c78678cd10f33f2c09275a06c007787061c1964e',
 'q-falkreath-enchanter-novice-goods':'856ccce95371b205af3c11274acbee62b71f00200cad9ac07fb2188cb4074888',
 'q-falkreath-enchanter-advanced-goods-trade':'aa0d65b2b700c5cb912f452fcb418687fc09bbc06d9199e10ac8fea51cf020b1',
 'q-falkreath-enchanter-expert-goods':'1aca8ebbbabfa20f923637f1683fbf156bb35d6e02ae029e1103a31075fcb7bb',
 'q-falkreath-enchanter-master-goods':'35288d64809ead85f8208dfc297f978bbe0eb39424dece3aa852320b76c3560f',
 'q-falkreath-cook-novice-pack':'e2588576d3f16d6beb3c6974f9597cb89f5bb8e15c97fdf68c7da89e28746c6b',
 'q-falkreath-cook-advanced-pack':'9651fefb1b79d4402a35d98d3b1b6ea472b7a3b9602d7d5ecf98ab6f4b2d18a3',
 'q-falkreath-cook-expert-pack':'afa4d8ed00dc85c8afc0ef1211f0a74731aada4fae49a513a09a98c4a95ca899',
 'q-falkreath-cook-master-pack':'349de73ba42cc55c850afdfe05f85b593a7439a9f264c8c09663c361a7671a13',
 'q-falkreath-alchemist-novice-pack':'72d0933da5e45e0925226e3779a88c7c938c7b3b05a9609b03fd27a0a95f3e40',
 'q-falkreath-alchemist-advanced-pack':'ecab44cb03d68ee2d3078c2f0f4ca40019d5c9dd03c23cc2f10d8a48daeb1670',
 'q-falkreath-alchemist-expert-pack':'05114dd44233148fd37d31cf37cb31c3c9e01f7ed6aae095e21d0ac9026beed7',
 'q-falkreath-alchemist-master-pack':'c348522a13d6a42849c30ef2e6b25e927bc350e9548d04a76785f479705bd0f5',
 'q-ravenrock-smith-novice-pack':'85d27e0f20fcc283eeadc84e4624a1a144f804a77fa134239895bc304a7a2e23',
 'q-ravenrock-smith-advanced-pack':'1c9d5d92d133817f9f66d1555973647a453ee6e0ca5c644c31042d1185240349',
 'q-ravenrock-smith-expert-pack':'5ab5397eb5e022661f65117b9c6f498e0069aa0ddf4fea0c2a77fecb548933b5',
 'q-ravenrock-smith-master-pack':'abe8a54f37f3582b65b2c9927ef875682db4d456927b26923f20fbafe599b1be',
 'q-ravenrock-woodworker-novice-pack':'e9fc2b7a306c7b0797989072fbeaa41d064010cdb264bd062237309ea9d9fbdf',
 'q-ravenrock-woodworker-advanced-pack':'da94953ec8afb3f15d463f4b49460affb20e2f8abda7eb26f565172b2694c04f',
 'q-ravenrock-woodworker-expert-pack':'533da63e45c73ce8c5a4f1e9043ff26fce7c7808f4c08a7f8247136af496ea67',
 'q-ravenrock-woodworker-master-pack':'c29ef589947c8f85209f479de41112ab907a85ba32f54f86085ef9419f1a2d15',
 'q-ravenrock-tailor-novice-pack':'4a0c6d949c831dfce0fc17a02d39d4d9c3f4fc56ed272d0e5324acac9b4e6eb4',
 'q-ravenrock-tailor-advanced-pack':'085596257ec4a94e83e27fe69464a0e9bf6665dd5b98ad03d49d05522f559eb0',
 'q-ravenrock-tailor-expert-pack-trade':'15255fbb8c82000fb0bb6263ffb69c35d2d15bf2fe51ad0849bf166b3e35c72f',
 'q-ravenrock-tailor-master-pack-trade':'a2195473ab93caa9e0507c99c2ed7be76bed26d8f05c89cc133de4f96d04ad62',
 'q-ravenrock-enchanter-novice-pack-trade':'d75a2062781558e4ce4498ba38f8d80f0ceb2a1364c6809d64bd990565812d7c',
 'q-ravenrock-enchanter-advanced-pack':'e74192de82e7d08ec916c7e5f811f4f89ac7276926acc8f7f09a3462500f5ce3',
 'q-ravenrock-enchanter-expert-pack':'899bf31506fdf53c095821bfc849b8c19c6bacbdc5307c48dcc1f20a5d07f33d',
 'q-ravenrock-enchanter-master-pack':'81b109b69748d5295a7caca0de6b217d26feb9927b5eaa294454564a5d9b5a01',
 'q-ravenrock-cook-novice-pack':'c3cd3f8f963a33db6516610c0f383e6acb443d39fb536dd185bfea5cad4246bc',
 'q-ravenrock-cook-advanced-pack':'500455dc18ac1905a4d74ab2c9240063417e1cb0fa450bc6b624f9052f25c2b3',
 'q-ravenrock-cook-expert-pack':'80427103dd4d638e5a6a143b404bc27b871fad6972572ccbb2307cf6b8086cea',
 'q-ravenrock-cook-master-pack':'75dcd4940bbe1143f87a5f68aceda64f94ab6a816d53e7ca1525a932b9a1d7be',
 'q-ravenrock-alchemist-novice-pack':'a05b6a8ca0905d850a43ce322a5b47aab387b1b2b6b330003163b54427a13235',
 'q-ravenrock-alchemist-advanced-pack':'cc338394974eb6fac334fd139e52978a78ba98e7c59c4e828d981c1b80ba860f',
 'q-ravenrock-alchemist-expert-pack':'89d64e7cfea213847c26a8051c61b8d5720eee416b7107a0cdf9a4974140ef45',
 'q-ravenrock-alchemist-master-pack':'228a0e25516321fd72acab016f04a2bc3879c894cdf402b73ac8241b3fbee927',
 'q-whiterun-charburner-forge-supply':'52ee3a354df18b4a19adab2f3456a0ad0d94533517f7bdaf6c64bb234c0fbe4b'
});
function prepareCommissions(author,catalog,native) {
 if(!Array.isArray(author)||author.length!==Object.keys(publication).length)throw Error('Invalid published commission catalogue.');
 author=copy(author);catalog=copy(catalog);
 if(new Set(author.map(row=>row&&row.id)).size!==author.length||author.some(row=>{
   if(!row||publication[row.id]!==row.sourceHash)return true;
   const {sourceHash,itemType,itemTypes,...definition}=row;return hash(definition)!==sourceHash;
  }))
  throw Error('Published commission definitions must remain available.');
 const ids=new Set();
 return author.map(source=>{
  const row=copy(source),merchant=row.merchant,place=merchant&&catalog.byRef[merchant.reference];
  const bundle=row.deliveryVersion===2;
  if(row.kind!=='commission'||!['novice','advanced','expert','master'].includes(row.tier)||
    row.cooldownHours!==[6,12,24,48][['novice','advanced','expert','master'].indexOf(row.tier)]||ids.has(row.id)||
    !place||place.role!==merchant.role||place.hold!==merchant.hold||place.bookHold!==merchant.bookHold||
    !Array.isArray(row.goods)||row.goods.length<(bundle?2:1)||row.goods.length>(bundle?5:1)||!row.reward||row.reward.source!=='merchant-purse'||
    row.reward.pricing!=='submitted-hold-price')throw Error('Commission source or appointed merchant cannot be verified.');
  ids.add(row.id);
  const good=row.goods[0];
  return {id:row.id,name:row.name,text:row.text,tier:row.tier,gate:row.gate,
   who:[row.gate.classKey||row.gate.profession,row.gate.half||row.gate.school,row.gate.rank].filter(Boolean).join(', '),
   merchantId:native.resolveMerchant(merchant.reference,merchant.base),merchantRef:merchant.reference,
   role:merchant.role,hold:merchant.hold,bookHold:merchant.bookHold,
   ...(bundle?{deliveryVersion:2,hours:row.cooldownHours,goods:row.goods.map(part=>({
     itemId:native.resolveItem(part.item,row.itemTypes[part.item]),itemDesc:part.item,count:part.count}))}:
     {itemId:native.resolveItem(good.item,row.itemType),itemDesc:good.item,count:good.count}),sourceHash:row.sourceHash};
 });
}
function createCommissions(deps) {
 const rows=new Map(),now=deps.now||Date.now,purses=deps.purses,transfer=deps.transfer;
 // Turned-in goods go on the trader's shelf, so they are the plain piece the
 // work's pay was priced for, as a sale's are (#4721): never a piece with a
 // condition, a tier, an enchantment, or one being worn.
 const offShelf=typeof deps.offShelf==='function'?deps.offShelf:entry=>!INVENTORY.plainPiece(entry);
 for(const source of deps.rows||[]) {
  const row=copy(source);
  const goods=row.deliveryVersion===2?row.goods:[row];
  if(!/^q-[a-z0-9-]{1,46}$/.test(row.id)||rows.has(row.id)||!Number.isInteger(row.merchantId)||row.merchantId<=0||
    !Array.isArray(goods)||goods.length<1||goods.length>5||new Set(goods.map(good=>good.itemId)).size!==goods.length||
    goods.some(good=>!Number.isInteger(good.itemId)||good.itemId<=0||good.itemId===15||
      !Number.isSafeInteger(good.count)||good.count<1||good.count>100000)||
    row.deliveryVersion===2&&![6,12,24,48].includes(row.hours)||
    typeof row.sourceHash!=='string'||!/^[0-9a-f]{64}$/.test(row.sourceHash)||typeof row.role!=='string'||!row.role)
   throw Error('Published commission authority cannot be verified.');
  rows.set(row.id,row);
 }
 function namespace() {
  if(purses.callerGuard!==true||typeof purses.ledgerStates!=='function'||typeof purses.stats!=='function')
   throw Error('Commission ledger admission is unavailable.');
  const stats=purses.stats(),all=purses.ledgerStates(),size=stats.catalogue+(stats.retired||0);
  if(!Array.isArray(all)||!Number.isInteger(size)||size<1||all.length!==size||
    new Set(all.map(row=>row.reference)).size!==size)throw Error('The complete commission ledger cannot be verified.');
  return all.filter(row=>row.state!==null).map(row=>{STATE.spendable(row.state);return row.state;});
 }
 // The staff's reward price for the good (#6180, Patrick, 15 Nov 2026,
 // q-6180-guild-prices): guild work is set by staff, every good it asks for has
 // a starting reward price, and staff change it in the game. The hold ledgers
 // (deps.prices) set only what the trader itself buys and sells.
 function quoteGood(row,good) {
  const price=deps.rewards&&typeof deps.rewards.price==='function'?deps.rewards.price(good.itemDesc):null;
  if(!price||!Number.isSafeInteger(price.gold)||price.gold<0||price.gold>2147483647||
    !Number.isSafeInteger(price.gold*good.count)||price.gold*good.count>2147483647||typeof price.name!=='string'||!price.name)return null;
  return {unit:price.gold,name:price.name};
 }
 function quoted(row) {
  const parts=row.deliveryVersion===2?row.goods:[row],goods=[];
  for(const part of parts) {
   const quote=quoteGood(row,part);if(!quote)return null;
   goods.push({item:{baseId:part.itemId,name:quote.name},count:part.count,unit:quote.unit});
  }
  const gold=goods.reduce((sum,good)=>sum+good.count*good.unit,0);
  if(!Number.isSafeInteger(gold)||gold>2147483647)return null;
  return {goods,gold,argument:row.deliveryVersion===2?hash([row.sourceHash,goods]):String(goods[0].unit)};
 }
 function promised(row,held) {
  const goods=held.goods||[{item:held.item,count:held.count,unit:held.unit}];
  const parts=row.deliveryVersion===2?row.goods:[row];
  return held.hash===row.sourceHash&&goods.length===parts.length&&goods.every((part,i)=>
   part.item.baseId===parts[i].itemId&&part.count===parts[i].count)&&
   (row.deliveryVersion===2?held.hours===row.hours:held.goods===undefined);
 }
 function eligibility(actor,row) {
  const result=typeof deps.eligible==='function'&&deps.eligible(actor,row.gate);
  return result===true ? {ok:true} : result && typeof result==='object' ? result : {ok:false,why:'eligibility'};
 }
 function context(actor,merchant,row) {
  if(!row||row.merchantId!==merchant)return null;
  const state=purses.read(merchant),human=transfer.identity(actor);
  if(!state||state.reference!==row.merchantRef||!STATE.owner(human))return null;
  STATE.spendable(state);
  return {state,human,key:STATE.key(human,row.id),jobs:STATE.read(state.commissions)};
 }
 // Work a character holds whose definition is no longer published (the
 // generated parcels republished under new IDs, #4163, Patrick's answer on
 // dec_8FzYKRdn6WnvL9dqIZZdpw, 6 Dec 2026) stays theirs at the trader whose
 // ledger holds it: it is listed there as retired, and they can leave it
 // without payment. Otherwise it would count against their three open jobs
 // with no row to see it on and no way to leave it.
 function retiredHeld(actor,merchant) {
  const state=purses.read(merchant),human=transfer.identity(actor),who=STATE.owner(human);
  if(!state||!who)return null;
  STATE.spendable(state);
  const jobs=STATE.read(state.commissions);
  const held=Object.keys(jobs.held).filter(name=>{const row=jobs.held[name];
   return row.owner===who&&!rows.has(row.job)&&STATE.key(human,row.job)===name;}).map(name=>jobs.held[name]);
  return {state,human,jobs,held};
 }
 function retiredContext(actor,merchant,id) {
  const found=rows.has(id)?null:retiredHeld(actor,merchant);
  if(!found||!found.held.some(row=>row.job===id))return null;
  return {state:found.state,human:found.human,key:STATE.key(found.human,id),jobs:found.jobs};
 }
 function matchesGood(entry, baseId) {
  if(offShelf(entry))return false;
  if(entry.baseId===baseId)return true;
  return typeof deps.baseDish==='function'&&deps.baseDish(entry.baseId)===baseId;
 }
 function isOff(id) {return typeof deps.off==='function'&&deps.off(id)===true;}
 function view(actor,merchant) {
  const result=[];
  for(const row of rows.values()) {
   const ctx=context(actor,merchant,row);if(!ctx)continue;
   const {state,human,key,jobs}=ctx,held=jobs.held[key],last=jobs.cool[key],at=now();
   const pending=state.pending&&state.pending.kind==='commission'&&state.pending.human&&
     STATE.owner(state.pending.human)===STATE.owner(human)&&state.pending.previous.commissions&&
     state.pending.previous.commissions.held[key];
   const original=held||pending;
   // Turned off by staff: offered to nobody new (Esc, Staff, Quests).
   if(!original&&isOff(row.id))continue;
   const quote=original?{goods:original.goods||[{item:original.item,count:original.count,unit:original.unit}],gold:original.gold}:quoted(row);
   const requirement=original?{ok:true}:eligibility(actor,row),gate=requirement.ok===true,waiting=!!state.pending;
   const cooldown=last&&at-STATE.cooldownAt(last)<STATE.cooldownWait(last);
   const inventory=original?INVENTORY.inventory(transfer.inventory(actor)):null;
   const enough=!!original&&quote.goods.every(good=>inventory.entries.filter(item=>matchesGood(item,good.item.baseId))
     .reduce((sum,item)=>sum+item.count,0)>=good.count);
   const open=!!original,openLimit=STATE.openCount(namespace(),human)>=3;
   const activeCool=Object.keys(jobs.cool).filter(key=>at-STATE.cooldownAt(jobs.cool[key])<STATE.cooldownWait(jobs.cool[key])).length;
   const room=jobs.serial<Number.MAX_SAFE_INTEGER&&Object.keys(jobs.held).length<STATE.MAX_HELD&&
     Object.keys(jobs.held).length+activeCool<STATE.MAX_COOL;
   const ready=deps.settlement.available()&&deps.settlement.canInventoryMutation(actor);
   const reason=waiting?'This trader is finishing a saved transfer.':!ready?'Trading is waiting for a saved inventory.':
     !gate?(requirement.detail || 'You do not meet this work\'s requirements.'):cooldown?'This work is still resting. Come back in '+(m=>m+(m===1?' minute.':' minutes.'))(Math.ceil((STATE.cooldownWait(last)-(at-STATE.cooldownAt(last)))/60000)):!quote?'Staff have set no reward for this work.':
     !open&&openLimit?'You already hold three commissions.':!open&&!room?'This trader cannot accept more work yet.':'';
   result.push({id:row.id,name:row.tier[0].toUpperCase()+row.tier.slice(1)+': '+row.name,kind:'commission',
    who:row.who,check:row.text+' '+reason,text:row.text,reason:reason,locations:row.hold+'; return to this '+row.role+'.',exactMerchant:true,
    state:open?'open':cooldown?'cooldown':!gate?'locked':reason?'unavailable':'available',
    hours:original&&original.hours||row.hours||6,count:row.count,item:quote?quote.goods[0].item.name:row.itemName||'the requested goods',gold:quote?quote.gold:null,
    goods:row.deliveryVersion===2?(row.goods.map((part,i)=>({count:part.count,name:quote?quote.goods[i].item.name:part.itemDesc}))):undefined,
    have:original?quote.goods.map(good=>inventory.entries.filter(item=>matchesGood(item,good.item.baseId))
      .reduce((sum,item)=>sum+item.count,0)):undefined,
    quoteToken:row.deliveryVersion===2&&quote&&!original?quote.argument:null,
    quotedUnit:row.deliveryVersion!==2&&quote?quote.goods[0].unit:null,token:original?original.token:null,waiting:waiting,
    waitUntil:cooldown?STATE.cooldownWait(last)+STATE.cooldownAt(last):0,left:STATE.abandonedCooldown(last),
    waitMinutes:cooldown?Math.ceil((STATE.cooldownWait(last)-at+STATE.cooldownAt(last))/60000):0,
    canTake:!open&&!reason,canReturn:open&&!waiting&&ready&&enough,canAbandon:open&&!waiting&&ready});
  }
  const retired=retiredHeld(actor,merchant);
  for(const held of retired?retired.held:[]) {
   const waiting=!!retired.state.pending,ready=deps.settlement.available()&&deps.settlement.canInventoryMutation(actor);
   const goods=held.goods||[{item:held.item,count:held.count}];
   result.push({id:held.job,name:'Retired work',kind:'commission',who:'',
    check:'That work is no longer offered. You can leave it without payment.'+
     (waiting?' This trader is finishing a saved transfer.':!ready?' Trading is waiting for a saved inventory.':''),
    locations:'Leave it with this trader.',exactMerchant:true,state:'open',hours:held.hours||6,count:goods[0].count,
    item:goods[0].item.name,gold:null,retired:true,goods:held.goods?goods.map(good=>({count:good.count,name:good.item.name})):undefined,
    quoteToken:null,quotedUnit:null,token:held.token,waiting,waitMinutes:0,
    canTake:false,canReturn:false,canAbandon:!waiting&&ready});
  }
  return result;
 }
 function act(actor,merchant,verb,id,argument,guards) {
  const row=rows.get(id),ctx=row?context(actor,merchant,row):retiredContext(actor,merchant,id);
  if(!ctx||!guards||typeof guards.current!=='function'||typeof guards.alive!=='function')return {ok:false,why:'session'};
  if(!row&&verb!=='abandon')return {ok:false,why:'retired'};
  const {state,human,key,jobs}=ctx;
  if(state.pending||!deps.settlement.available()||!deps.settlement.canInventoryMutation(actor))return {ok:false,why:'waiting'};
  if(typeof argument!=='string')return {ok:false,why:'session'};
  const number=/^@(0|[1-9][0-9]*)$/.test(argument)?Number(argument.slice(1)):NaN;
  if(!(verb==='take'&&row.deliveryVersion===2? /^@[0-9a-f]{64}$/.test(argument):Number.isSafeInteger(number)))return {ok:false,why:'session'};
  function current(fresh,quote) {
   if(!guards.current()||STATE.owner(transfer.identity(actor))!==STATE.owner(human))return false;
   if(fresh) {
    const again=quoted(row);
    if(!again||again.argument!==quote.argument||eligibility(actor,row).ok!==true)return false;
   }
   const count=STATE.openCount(namespace(),human);
   return (!fresh||count<3)&&guards.current()&&guards.alive();
  }
  if(verb==='take') {
   if(isOff(id))return {ok:false,why:'retired'};
   const requirement=eligibility(actor,row);
   if(requirement.ok!==true)return requirement;
   const quote=quoted(row);if(!quote||'@'+quote.argument!==argument)return {ok:false,why:'price'};
   if(STATE.openCount(namespace(),human)>=3)return {ok:false,why:'open-limit'};
   const terms=row.deliveryVersion===2?{hash:row.sourceHash,goods:quote.goods,hours:row.hours}:
     {hash:row.sourceHash,...quote.goods[0]},at=now();
   const accepted=STATE.reserve(jobs,human,id,terms,at);
   if(!accepted.ok)return accepted;
   const next=Object.assign({},state,{commissions:accepted.next});
   const saved=deps.settlement.changeCommissions(merchant,state,next,human,()=>current(true,quote),{kind:'reserve',job:id,terms,at});
   return {ok:!!saved,why:saved?'':'session'};
  }
  const held=jobs.held[key];
  if(!held||held.token!==number)return {ok:false,why:'session'};
  if(verb==='abandon') {
   const at=now(),leaveSeconds=typeof deps.leaveSeconds==='function'?deps.leaveSeconds():0,released=STATE.cancel(jobs,human,id,number,at,leaveSeconds);if(!released.ok)return released;
   const saved=deps.settlement.changeCommissions(merchant,state,Object.assign({},state,{commissions:released.next}),human,()=>current(false),
     {kind:'cancel',job:id,token:number,at,leaveSeconds});
   return {ok:!!saved,why:saved?'':'session'};
  }
  if(verb!=='return')return {ok:false,why:'request'};
  if(!promised(row,held))return {ok:false,why:'recovery'};
  const completed=STATE.finish(jobs,human,id,number,now());if(!completed.ok)return completed;
  const expected=INVENTORY.inventory(transfer.inventory(actor));
  let debit=expected,stock=copy(state.stock);
  try {
   for(const good of held.goods||[{item:held.item,count:held.count,unit:held.unit}]) {
    const outgoing=INVENTORY.takeEntries(debit,good.item.baseId,good.count,offShelf,deps.baseDish);
    debit=outgoing.inventory;stock=deps.addStock(stock,outgoing.entries,good.item.name);
   }
  }catch(error){return {ok:false,why:'short'};}
  // The pay is new gold: the trader's purse is the same after (#6180).
  const next={purse:state.purse,stock,supply:copy(state.supply||{}),commissions:completed.next};
  const moved=deps.settlement.begin({merchantId:merchant,humanId:actor,profileId:human.profileId,kind:'commission',
   previous:state,next,expected,debit,credit:held.gold?[{baseId:15,count:held.gold}]:[],caller:()=>current(false)});
  // A turn-in finishes once the save storage acknowledges it, a later tick (#5419): the trader says it then.
  return {ok:!!moved.done,why:moved.done?'':'waiting',
   settling:!moved.done&&moved.accepted&&typeof moved.id==='string'?{id:moved.id,gold:held.gold,name:row.name}:undefined};
 }
 return {has:(id,actor,merchant)=>rows.has(id)||actor!==undefined&&!!retiredContext(actor,merchant,id),view,act};
}
module.exports={createCommissions,prepareCommissions,publication};
return module.exports;})();
const QUEST_TRANSACTIONS = (function () { const module = {exports:{}};
'use strict';
var inventoryTools=typeof MERCHANT_SETTLEMENT!=='undefined'?MERCHANT_SETTLEMENT:require('./merchant-settlement');
function same(a,b) {
  if(a===b)return true;
  if(!a || !b || typeof a!=='object' || typeof b!=='object' || Array.isArray(a)!==Array.isArray(b))return false;
  var left=Object.keys(a).sort(),right=Object.keys(b).sort();
  return left.length===right.length && left.every(function(key,i){return key===right[i] && same(a[key],b[key]);});
}
function nativeRevision(value) {
  return typeof value==='string' && value.length>0 && value.length<=20 && value[0]!=='0' &&
    !/[^0-9]/.test(value) && (value.length<20 || value<='18446744073709551615');
}
function targetIdentity(mp,actor) {
  try {
    var ai=mp.getNpcAIState(actor),desc=mp.getDescFromId(actor);
    if(!ai || !Number.isInteger(ai.profileId) || !Number.isSafeInteger(ai.lifeGeneration) ||
        ai.lifeGeneration<0 || typeof desc!=='string' || !desc || !nativeRevision(ai.runtimeLifeIdentity))return null;
    return JSON.stringify({desc:desc,profileId:ai.profileId,life:ai.lifeGeneration,body:ai.runtimeLifeIdentity});
  } catch(error) { return null; }
}
function actorIdentity(mp,actor) {
  try {
    var ai=mp.getNpcAIState(actor),desc=mp.getDescFromId(actor),runtime=mp.getActorRuntimeIdentity(actor);
    if(!ai || ai.isHuman!==true || !Number.isInteger(ai.profileId) || ai.profileId<=0 ||
        !Number.isSafeInteger(ai.lifeGeneration) || ai.lifeGeneration<0 || typeof desc!=='string' || !desc ||
        !nativeRevision(runtime))return null;
    return JSON.stringify({desc:desc,profileId:ai.profileId,life:ai.lifeGeneration,runtime:runtime});
  } catch(error) { return null; }
}
function createQuestTransactions(deps) {
  var mp=deps.mp,active=true,property=deps.property || 'thornswoodQuests';
  var log=deps.log || function(){};
  function report(message,error) {try{log(message+String(error));}catch(ignored){}}
  function available() {
    return active && typeof deps.withInventoryMutation==='function' && !!mp &&
      ['compareAndSetActorProperty','compareAndSetInventoryAndProperty','getInventoryReceipt','getSavedInventoryReceipt',
        'get','getIdFromDesc','getDescFromId','getNpcAIState','getActorRuntimeIdentity'].every(function(key){return typeof mp[key]==='function';});
  }
  function identity(actor) {
    return active ? actorIdentity(mp,actor) : null;
  }
  function commit(actor,expectedRecord,nextRecord,changes,admission,abandoned) {
    if(!available())return {ok:false,why:'unavailable'};
    try {
      var token=identity(actor);
      if(!token)return {ok:false,why:'identity'};
      // Match the addon's JSON boundary, including omitted optional fields.
      nextRecord=JSON.parse(JSON.stringify(nextRecord));
      if(!Array.isArray(changes))throw new Error('Invalid quest goods.');
      var collecting=changes.some(function(change){return change && change.upTo!==undefined;});
      if(collecting || abandoned!==undefined) {
        if(!collecting || !abandoned || typeof abandoned!=='object' || Array.isArray(abandoned) ||
            Object.keys(abandoned).sort().join(',')!=='quest,until' ||
            typeof abandoned.quest!=='string' || !/^[a-z][a-z0-9-]{0,127}$/.test(abandoned.quest) ||
            abandoned.until!==null && (!Number.isSafeInteger(abandoned.until) || abandoned.until<=0) ||
            !expectedRecord || !expectedRecord.open || !Object.prototype.hasOwnProperty.call(expectedRecord.open,abandoned.quest) ||
            !nextRecord.open || Object.prototype.hasOwnProperty.call(nextRecord.open,abandoned.quest) ||
            !changes.length || changes.some(function(change){return !change || change.count>=0 || change.upTo!==true;}))
          throw new Error('Invalid quest abandonment.');
      }
      if(changes.length===0) {
        var metadataOwner=JSON.parse(token);
        if(!available() || identity(actor)!==token)return {ok:false,why:'identity'};
        if(admission!==undefined && (typeof admission!=='function' || admission()!==true))return {ok:false,why:'session'};
        try {
          var committed=mp.compareAndSetActorProperty(actor,metadataOwner.profileId,
            {name:property,expected:expectedRecord===undefined?null:expectedRecord,replacement:nextRecord,
              expectedLifeGeneration:metadataOwner.life,expectedRuntimeIdentity:metadataOwner.runtime});
          return {ok:committed===true,why:committed===true?'':'changed'};
        } catch(error) {
          // A metadata save that threw can still have written: the record
          // read back says which (#4524). The new record is a save, the old
          // one a refusal; only anything else, or no answer, is unknown.
          try {
            var record=mp.get(actor,property);
            if(identity(actor)===token) {
              if(same(record,nextRecord))return {ok:true};
              if(same(record==null?null:record,expectedRecord==null?null:expectedRecord)) {
                report('quest metadata refused: ',error);
                return {ok:false,why:'unwritten'};
              }
            }
          } catch(readError) { /* Unreadable outcomes revoke the service below. */ }
          active=false;
          report('quest metadata outcome is unknown; service revoked: ',error);
          return {ok:false,why:'unavailable',uncertain:true};
        }
      }
      return deps.withInventoryMutation(actor,function(human,stillActive){
        if(!available() || !stillActive())return {ok:false,why:'unavailable'};
        if(identity(actor)!==token)return {ok:false,why:'identity'};
        var owner=JSON.parse(token);
        if(owner.desc!==human.desc || owner.profileId!==human.profileId)return {ok:false,why:'identity'};
        var receipt=mp.getInventoryReceipt(actor);
        if(mp.getSavedInventoryReceipt(actor)!==receipt)return {ok:false,why:'waiting'};
        var oldReceipt=JSON.parse(receipt),sequence=1;
        if(oldReceipt!==null) {
          if(!oldReceipt || Object.keys(oldReceipt).length!==3 || oldReceipt.actor!==human.desc ||
              oldReceipt.profile!==human.profileId || !Number.isSafeInteger(oldReceipt.sequence) || oldReceipt.sequence<1)
            throw new Error('Quest inventory receipt cannot be verified.');
          sequence=oldReceipt.sequence+1;
        }
        if(!Number.isSafeInteger(sequence))throw new Error('Quest inventory receipt sequence is exhausted.');
        var before=inventoryTools.inventory(mp.get(actor,'inventory')),next=before,short=false;
        changes.forEach(function(change){
          if(!Number.isSafeInteger(change.count) || change.count===0)throw new Error('Invalid quest goods.');
          if(change.upTo!==undefined && (change.upTo!==true || change.count>0))throw new Error('Invalid quest collection.');
          var baseId=mp.getIdFromDesc(change.item);
          if(!Number.isInteger(baseId) || baseId<=0 || baseId>0xffffffff)throw new Error('Quest goods are unavailable.');
          if(change.count<0) {
            var amount=-change.count;
            // Only abandonment requests up-to collection. Plan it from this
            // locked snapshot; the final CAS fences both goods and quest.
            if(change.upTo===true) {
              amount=Math.min(amount,next.entries.reduce(function(n,row){return row.baseId===baseId?n+row.count:n;},0));
              if(amount < -change.count)short=true;
            }
            if(amount>0)next=inventoryTools.takeEntries(next,baseId,amount).inventory;
          } else next=inventoryTools.addEntries(next,[{baseId:baseId,count:change.count}]);
        });
        if(short) {
          if(!abandoned || abandoned.until===null || !nextRecord.cool || typeof nextRecord.cool!=='object' || Array.isArray(nextRecord.cool))
            throw new Error('The normal quest cooldown is unavailable.');
          var previous=nextRecord.cool[abandoned.quest];
          if(previous!==undefined && (!Number.isSafeInteger(previous) || previous<0))throw new Error('The quest cooldown cannot be verified.');
          nextRecord.cool[abandoned.quest]=Math.max(previous || 0,abandoned.until);
          if(Buffer.byteLength(JSON.stringify(nextRecord),'utf8')>16384)throw new Error('The quest record is too large.');
        }
        var nextReceipt=JSON.stringify({actor:human.desc,profile:human.profileId,sequence:sequence});
        if(!stillActive() || !available() || identity(actor)!==token)return {ok:false,why:'identity'};
        if(admission!==undefined && (typeof admission!=='function' || admission()!==true))return {ok:false,why:'session'};
        try {
          var changed=mp.compareAndSetInventoryAndProperty(actor,before,receipt,next,sequence,human.profileId,
            {name:property,expected:expectedRecord===undefined?null:expectedRecord,replacement:nextRecord,
              expectedLifeGeneration:owner.life,expectedRuntimeIdentity:owner.runtime});
          return {ok:changed===true,why:changed===true?'':'changed'};
        } catch(error) {
          // Publication can fail after the atomic live edit. Read back that
          // identity and receipt; never compensate, replay, or infer a save.
          try {
            if(identity(actor)===token) {
              var live=mp.getInventoryReceipt(actor),record=mp.get(actor,property);
              if(live===nextReceipt && same(record,nextRecord))return {ok:true};
              if(live===receipt && same(record==null?null:record,expectedRecord==null?null:expectedRecord)) {
                report('quest transaction refused: ',error);
                return {ok:false,why:'unwritten'};
              }
            }
          } catch(readError) { /* An unreadable outcome is revoked below before diagnostics. */ }
          active=false;
          report('quest transaction outcome is unknown; service revoked: ',error);
          return {ok:false,why:'unavailable',uncertain:true};
        }
      });
    } catch(error) {
      report('quest transaction unavailable: ',error);
      return {ok:false,why:'unwritten'};
    }
  }
  return {commit:commit,identity:identity,available:available,shutdown:function(){active=false;}};
}
module.exports={createQuestTransactions:createQuestTransactions,actorIdentity:actorIdentity,targetIdentity:targetIdentity};
return module.exports;})();
const QUEST_ELIGIBILITY = (function () { const module = {exports:{}};
'use strict';
// Pure eligibility for the expanded catalogue. The caller owns session fences
// and reads saved state without entering character initialization or migration.
function record(value) {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}
function field(value, key) {
  if (!record(value)) return undefined;
  var desc = Object.getOwnPropertyDescriptor(value, key);
  return desc && desc.enumerable && Object.prototype.hasOwnProperty.call(desc, 'value') ? desc.value : undefined;
}
function strings(value) {
  if (!Array.isArray(value)) return null;
  var out = [];
  for (var i = 0; i < value.length; i++) {
    var desc = Object.getOwnPropertyDescriptor(value, i);
    if (!desc || !desc.enumerable || !Object.prototype.hasOwnProperty.call(desc, 'value') ||
        typeof desc.value !== 'string') return null;
    out.push(desc.value);
  }
  return out;
}
function createQuestEligibility(source) {
  var table, spellIds;
  try {
    table = JSON.parse(JSON.stringify(source.table));
    spellIds = JSON.parse(JSON.stringify(source.spellIds));
    if (!record(table) || !Array.isArray(table.ranks) ||
        table.ranks.join(',') !== 'novice,advanced,expert,master' ||
        !record(table.classes) || !record(table.professions) ||
        !Array.isArray(table.schools) || !record(table.spells) || !record(spellIds)) throw Error('metadata');
  } catch (error) { throw new Error('Invalid quest eligibility metadata.'); }
  var ranks = table.ranks;
  function validate(gate) {
    function invalid() { throw new Error('Invalid quest gate.'); }
    if (!record(gate)) return invalid();
    var prototype = Object.getPrototypeOf(gate);
    if (prototype !== null && prototype !== Object.prototype) return invalid();
    var keys = Reflect.ownKeys(gate), out = Object.create(null);
    keys.forEach(function (key) {
      if (['open', 'classKey', 'profession', 'rank', 'half', 'school'].indexOf(key) < 0 ||
          (key === 'open' ? field(gate, key) !== true : typeof field(gate, key) !== 'string')) invalid();
      out[key] = field(gate, key);
    });
    if (keys.length === 1 && out.open === true) return Object.freeze(out);
    if (field(out, 'open') !== undefined || ranks.indexOf(out.rank) < 0) return invalid();
    if (field(out, 'classKey') !== undefined) {
      if (keys.length !== 2 || !field(table.classes, out.classKey)) return invalid();
    } else {
      var profession = field(table.professions, out.profession);
      if (!record(profession)) return invalid();
      if (out.profession === 'mage') {
        if (field(out, 'half') !== undefined || keys.length !== (field(out, 'school') === undefined ? 2 : 3) ||
            field(out, 'school') !== undefined && table.schools.indexOf(out.school) < 0 ||
            out.rank === 'master' && field(out, 'school') === undefined) return invalid();
      } else if (field(out, 'school') !== undefined ||
          keys.length !== (field(out, 'half') === undefined ? 2 : 3) ||
          !record(profession.halves) || field(out, 'half') !== undefined && !field(profession.halves, out.half) ||
          out.rank === 'master' && field(out, 'half') === undefined) return invalid();
    }
    return Object.freeze(out);
  }
  function check(gate, state) {
    function missing(detail) { return {ok:false, why:'eligibility', detail:detail}; }
    function title(key) { return key.charAt(0).toUpperCase() + key.slice(1); }
    try {
      gate = validate(gate);
      if (gate.open === true) return {ok:true};
      var standing = field(state, 'ranks');
      if (field(state, 'v') !== 1 || !record(standing)) return missing();
      function hasRank(key) {
        var index = ranks.indexOf(field(standing, key));
        return index >= 0 && index >= ranks.indexOf(gate.rank);
      }
      function rankOf(name) { return missing('This work requires ' + title(gate.rank) + ' standing in ' + name + '.'); }
      if (field(gate, 'classKey') !== undefined) {
        var cls = table.classes[gate.classKey].name || title(gate.classKey);
        if (field(state, 'cls') !== gate.classKey) return missing('This work requires the ' + cls + ' class.');
        return hasRank(gate.classKey) ? {ok:true} : rankOf(cls);
      }
      var profession = table.professions[gate.profession], name = profession.name || title(gate.profession);
      if (field(state, 'prof') !== gate.profession) return missing('This work requires the ' + name + ' profession.');
      if (gate.profession !== 'mage') {
        var halves = Object.keys(profession.halves);
        var qualified = field(gate, 'half') !== undefined ? hasRank(gate.half) : halves.some(hasRank);
        return qualified ? {ok:true} : rankOf(gate.half ? profession.halves[gate.half] : name);
      }
      var schools = strings(field(state, 'schools'));
      if (!schools || schools.some(function (s) {return table.schools.indexOf(s) < 0;})) return missing();
      var selected = field(gate, 'school') !== undefined ? [gate.school] : schools;
      var ranked = selected.some(function (school) { return schools.indexOf(school) >= 0 && hasRank(school); });
      if (!ranked) return rankOf(gate.school ? title(gate.school) : 'a school of magic');
      if (gate.rank !== 'master') return {ok:true};
      // A master gate names exactly one school. Its mastered spell is required as well as the saved rank.
      var known = strings(field(field(state, 'spells'), 'known'));
      var master = field(field(table.spells, gate.school), 'master');
      var mastered = !!known && Array.isArray(master) && known.some(function (spell) {
        var desc = field(spellIds, spell);
        return master.indexOf(spell) >= 0 && typeof desc === 'string' &&
          /^[0-9a-f]{1,6}:[^:\r\n]+\.(?:esm|esp|esl)$/i.test(desc);
      });
      return mastered ? {ok:true} : missing('This work requires a Master ' + title(gate.school) + ' spell.');
    } catch (error) { return missing(); }
  }
  function allows(gate, state) { return check(gate,state).ok; }
  return Object.freeze({validate: validate, allows: allows, check: check});
}
module.exports = {createQuestEligibility: createQuestEligibility};
return module.exports;})();
const KILL_CONTRACTS = (function () { const module = {exports:{}};
'use strict';
var identityTools=typeof QUEST_TRANSACTIONS!=='undefined'?QUEST_TRANSACTIONS:require('./quest-transactions');
var SPEC=[
  {id:'wolf',hold:'Whiterun',place:'White River Watch',count:1,world:'151f9',refs:{'86a88':'e1672'}},
  {id:'sabre',hold:'Eastmarch',place:'Lost Knife Hideout',count:1,world:'1a337',refs:{'1ce7b':'59397'}},
  {id:'camp',hold:'Whiterun',place:'Halted Stream Camp',count:3,world:'3c',bounds:[14000,18000,16000,22000],
    refs:{'50533':'b623b','50549':'b6fcd','5054a':'1e79f','5054e':'b623b'}},
  {id:'bear',hold:'the Rift',place:'Pinepeak Cavern',count:1,world:'15230',refs:{'19f3e':'1e7a4'}},
  // The lowest tier's skeletons (#8854), at the four places the barrow's draugr stood.
  {id:'barrow',hold:'Falkreath',place:'Bleak Falls Temple',count:1,world:'371de',
    refs:{'1d219':'2d1e0','380b3':'52543','380b5':'524e5','380b7':'524e5'}},
  {id:'giant',hold:'Whiterun',place:'Guldun Rock',count:1,world:'3c',bounds:[71200,74000,-12300,-8500],
    refs:{'664f4':'3053f','bb986':'23aae'}}
];
// Bleak Falls moved one slot to the Sanctum. Earlier Temple kills still
// count toward saved work, but this placement is no longer a live source.
// Bleakwind Basin is an abandoned camp (#9582), so its giants are gone too.
var RETIRED_SOURCES={'380b8:Skyrim.esm':'barrow','33f9f:Skyrim.esm':'giant','33fa3:Skyrim.esm':'giant'};
function own(o,key){return Object.prototype.hasOwnProperty.call(o,key);}
function object(o){return !!o && typeof o==='object' && !Array.isArray(o);}
function copy(o){return JSON.parse(JSON.stringify(o));}
function generation(n){return Number.isSafeInteger(n) && n>=0;}
function point(p){return Array.isArray(p) && p.length===3 && p.every(Number.isFinite);}
function speciesOf(race) {
  if(typeof race!=='string')return '';
  var lower=race.toLowerCase();
  if(lower.indexOf('sabre')>=0)return 'sabre-cat';
  return lower.replace(/race$/,'');
}
var SPECIES={wolf:'wolf',sabre:'sabre-cat',bear:'bear',barrow:'skeleton',giant:'giant'};
var BANDITS={'50533':'imperial','50549':'imperial','5054a':'breton','5054e':'imperial'};
var PLAYABLE_SPECIES=new Set(['argonian','breton','darkelf','highelf','imperial','khajiit','nord','orc','redguard','woodelf']);
// A leveled placement keeps its authored parent for saved work, while the
// installed Last plugin replaces the base with the draw the native actor uses.
function sourceBase(kept,leveledBases,authored) {
  var chosen=kept[1];
  if (chosen===authored) return chosen;
  if (leveledBases && own(leveledBases,kept[0]) && leveledBases[kept[0]]===authored &&
      typeof chosen==='string' && /^[0-9a-f]+:[^:]+$/i.test(chosen)) return chosen;
  return null;
}
function createKillContracts(deps) {
  var mp=deps.mp, sources={},byId={},rows=[];
  var expanded=deps.expandedRows===undefined ? [] : copy(deps.expandedRows);
  if(!Array.isArray(expanded) || expanded.length>11)throw new Error('Invalid expanded kill source catalogue');
  if(!deps.population || !Array.isArray(deps.population.keep))throw new Error('Kill source catalogue is unavailable.');
  var leveledBases=deps.population.leveledBases;
  SPEC.forEach(function(spec){
    var row={id:spec.id,hold:spec.hold,place:spec.place,count:spec.count,world:spec.world+':Skyrim.esm',
      bounds:spec.bounds,refs:[]};
    Object.keys(spec.refs).forEach(function(local){
      var ref=local+':Skyrim.esm',base=spec.refs[local]+':Skyrim.esm';
      var matches=deps.population.keep.filter(function(r){return r[0]===ref;});
      var kept=matches[0];
      var liveBase=kept && sourceBase(kept,leveledBases,base);
      var species=kept && kept[12];
      var speciesMatches=spec.id==='camp' && liveBase!==base
        ? PLAYABLE_SPECIES.has(species) : species===(spec.id==='camp'?BANDITS[local]:SPECIES[spec.id]);
      if(matches.length!==1 || !liveBase || kept[2]!==row.world || !point(kept[3]) ||
          !Number.isFinite(kept[4]) || kept[4]<=0 || !speciesMatches ||
          spec.id==='camp' && kept[6]!=='enemy')throw new Error('Kill source disagrees with the kept cast: '+ref);
      sources[ref]={row:row,base:liveBase,species:species,role:spec.id==='camp'?'bandit':species,
        pos:kept[3].slice(),leash:kept[4]};row.refs.push(ref);if(!row.position)row.position=kept[3].slice();
    });
    byId[row.id]=row;rows.push(row);
  });
  expanded.forEach(function(spec){
    if(!object(spec) || typeof spec.id!=='string' || !/^q-[a-z0-9-]{1,46}$/.test(spec.id) || own(byId,spec.id) ||
        spec.kind!=='kill' || !object(spec.merchant) || typeof spec.merchant.hold!=='string' ||
        !Array.isArray(spec.targets) || spec.targets.length<1 || spec.targets.length>8 || !spec.targets.every(object) ||
        !Number.isInteger(spec.count) || spec.count<1 || spec.count>spec.targets.length)
      throw new Error('Invalid expanded kill source');
    var first=spec.targets[0],row={id:spec.id,hold:spec.merchant.hold,place:first.locationName,count:spec.count,
      world:first.world||first.cell,refs:[]};
    // A published job never changes, and it says who to beat and where. How
    // strong they are, how far they walk and when they come back are the
    // cast's, read from it here, and change when a place gets a tier (#10092).
    spec.targets.forEach(function(target){
      var matches=deps.population.keep.filter(function(kept){return kept[0]===target.ref;}),kept=matches[0];
      var liveBase=kept && sourceBase(kept,leveledBases,target.base);
      if(typeof target.ref!=='string' || typeof target.species!=='string' || !target.species ||
          own(sources,target.ref) || own(RETIRED_SOURCES,target.ref) || matches.length!==1 || !liveBase || kept[2]!==row.world ||
          (target.world||target.cell)!==row.world || !point(target.pos) ||
          JSON.stringify(kept[3])!==JSON.stringify(target.pos) || !Number.isFinite(kept[4]) || kept[4]<=0 ||
          kept[6]!==target.role || !['enemy','animal'].includes(target.role) ||
          kept[12]!==target.species || !!(kept[11]&2)!==!!target.ambush)
        throw new Error('Expanded kill source disagrees with the kept cast: '+target.ref);
      sources[target.ref]={row:row,base:liveBase,species:target.species,role:target.role,
        pos:kept[3].slice(),leash:kept[4]};row.refs.push(target.ref);if(!row.position)row.position=target.pos.slice();
    });
    byId[row.id]=row;rows.push(row);
  });
  function history(b) {
    var raw=own(b,'killHistory')?b.killHistory:b.expected?b.expected.killHistory:undefined;
    if(raw===undefined)return {};
    if(!object(raw) || Object.keys(raw).some(function(ref){return !(own(sources,ref) || own(RETIRED_SOURCES,ref)) || !generation(raw[ref]);}))return null;
    return copy(raw);
  }
  function uncertain(b) {
    var raw=own(b,'killUncertain')?b.killUncertain:b.expected?b.expected.killUncertain:undefined;
    if(raw===undefined)return {};
    if(!object(raw) || Object.keys(raw).some(function(id){return !own(byId,id) || raw[id]!==true;}))return null;
    return copy(raw);
  }
  function validEntry(row,entry,retained) {
    if(!object(entry) || !generation(entry.kills) || entry.kills>row.count)return false;
    var credited=entry.credited;
    if(credited===undefined && entry.kills===0)return true;
    if(!Array.isArray(credited) || credited.length!==entry.kills)return false;
    var seen={};
    return credited.every(function(body){
      if(!object(body) || typeof body.ref!=='string' ||
          (row.refs.indexOf(body.ref)<0 && RETIRED_SOURCES[body.ref]!==row.id) || !generation(body.life) ||
          !retained || !own(retained,body.ref) || retained[body.ref]<body.life)return false;
      var key=JSON.stringify([body.ref,body.life]);
      if(own(seen,key))return false;seen[key]=true;return true;
    });
  }
  // Switched off while its dungeon is away between turns (dungeon-rest.ts, #10367): it comes back with the dungeon.
  function away(id) {return typeof deps.away==='function' && deps.away(id)===true;}
  // Staff shut its dungeon down (dungeon-rest.ts): nobody is sent there, and work already held waits.
  function shut(row) {return typeof deps.shut==='function' && row.refs.some(function(ref){return deps.shut(mp.getIdFromDesc(ref))===true;});}
  function snapshot(id,orAway) {
    try {
      var ref=mp.getDescFromId(id),source=sources[ref];
      if(!source)return null;
      var ai=mp.getNpcAIState(id),token=identityTools.targetIdentity(mp,id);
      if(!ai || ai.isHuman!==false || ai.isServerControlled!==true || ai.isDisabled===true && !(orAway && away(id)) ||
          !generation(ai.lifeGeneration) || !point(ai.pos) || typeof token!=='string' ||
          mp.get(id,'baseDesc')!==source.base || mp.get(id,'worldOrCellDesc')!==source.row.world ||
          typeof deps.raceOf!=='function' || speciesOf(deps.raceOf(id))!==source.species)return null;
      var body=JSON.parse(token);
      if(body.desc!==ref || body.life!==ai.lifeGeneration || body.body!==ai.runtimeLifeIdentity)return null;
      var distance=ai.pos.reduce(function(n,v,i){return n+Math.pow(v-source.pos[i],2);},0);
      var box=source.row.bounds;
      if(distance>source.leash*source.leash || box && (ai.pos[0]<box[0] || ai.pos[0]>box[1] || ai.pos[1]<box[2] || ai.pos[1]>box[3]))return null;
      return {ref:ref,life:ai.lifeGeneration,dead:ai.isDead===true,row:source.row};
    } catch(error){return null;}
  }
  // The work may be taken while its dungeon is away, and waits for it. A kill is only ever of one that is there.
  function bodies(row) {
    try {
      var result=row.refs.map(function(ref){return snapshot(mp.getIdFromDesc(ref),true);});
      return result.every(Boolean)?result:null;
    } catch(error){return null;}
  }
  function take(b,id) {
    var row=own(byId,id)?byId[id]:null,retained=history(b),doubt=uncertain(b);
    if(!row)return {ok:false,why:'unknown'};
    if(own(b.open,id))return {ok:false,why:'open'};
    if(!retained || !doubt)return {ok:false,why:'recovery'};
    var current=shut(row)?null:bodies(row);
    if(!current)return {ok:false,why:'unavailable'};
    current.forEach(function(body){
      if(doubt[id] || body.dead)retained[body.ref]=Math.max(own(retained,body.ref)?retained[body.ref]:-1,body.life);
    });
    delete doubt[id];
    b.killHistory=retained;b.killUncertain=doubt;b.open[id]={drawn:0,kills:0,credited:[]};
    return {ok:true};
  }
  function credit(b,killer,victim) {
    var owner=deps.identity(killer);
    if(typeof owner!=='string' || !owner)return {ok:false,why:'identity'};
    var body=snapshot(victim),retained=history(b),doubt=uncertain(b);
    if(!body || !body.dead)return {ok:false,why:'target'};
    var entry=b.open[body.row.id];
    if(!retained || !doubt || doubt[body.row.id] || !validEntry(body.row,entry,retained))return {ok:false,why:'recovery'};
    if(entry.kills>=body.row.count || own(retained,body.ref) && retained[body.ref]>=body.life)return {ok:false,why:'duplicate'};
    // A contract of several kills is that many different sources (#4775): the
    // camp's three bandits are three of its bandits, as the expanded rows' own
    // count, never more than their targets, already reads. A bandit that comes
    // back after its return time is the same bandit in a new life.
    if((entry.credited || []).some(function(c){return c.ref===body.ref;}))return {ok:false,why:'duplicate'};
    if(deps.identity(killer)!==owner)return {ok:false,why:'identity'};
    entry=copy(entry);entry.kills++;entry.credited=(entry.credited || []).concat([{ref:body.ref,life:body.life}]);
    retained[body.ref]=body.life;b.killHistory=retained;b.open[body.row.id]=entry;
    return {ok:true};
  }
  function ready(b,id) {
    var row=own(byId,id)?byId[id]:null,retained=history(b),doubt=uncertain(b),entry=b.open[id];
    return !!row && !!retained && !!doubt && !doubt[id] && validEntry(row,entry,retained) && entry.kills===row.count;
  }
  function verified(b,id) {
    var row=own(byId,id)?byId[id]:null,retained=history(b),doubt=uncertain(b);
    return !!row && !!retained && !!doubt && (!own(b.open,id) || !doubt[id] && validEntry(row,b.open[id],retained));
  }
  function abandon(b,id) {
    var row=own(byId,id)?byId[id]:null,doubt=uncertain(b);
    if(!row || !own(b.open,id))return {ok:false,why:'none'};
    if(!doubt)return {ok:false,why:'recovery'};
    if(!validEntry(row,b.open[id],history(b)))doubt[id]=true;
    b.killUncertain=doubt;delete b.open[id];return {ok:true};
  }
  return {rows:rows,available:function(id){return own(byId,id) && !shut(byId[id]) && !!bodies(byId[id]);},
    shut:function(id){return own(byId,id) && shut(byId[id]);},
    away:function(id){return own(byId,id) && byId[id].refs.some(function(ref){return away(mp.getIdFromDesc(ref));});},
    take:take,credit:credit,ready:ready,verified:verified,abandon:abandon};
}
module.exports={createKillContracts:createKillContracts};
return module.exports;})();
const MERCHANT_ROLES = (function () { const module = {exports:{}};
'use strict';
// Role admission does not retire actors or write economy state.
function prepareMerchantRoleStage(population,catalog,stage,native) {
  const roles=['Smith','Woodworker','Tailor','Enchanter','Cook','Alchemist'];
  const holds={whiterun:'Whiterun',solitude:'Haafingar',riften:'the Rift',markarth:'the Reach',
    windhelm:'Eastmarch',morthal:'Hjaalmarch',dawnstar:'the Pale',winterhold:'Winterhold',
    falkreath:'Falkreath',ravenrock:'Solstheim'};
  const fail=()=>{throw new Error('Merchant role stage cannot be verified');};
  const object=value=>value!==null && typeof value==='object' && !Array.isArray(value);
  const own=(value,key)=>Object.prototype.hasOwnProperty.call(value,key);
  const identity=value=>typeof value==='string' && /^([1-9a-f][0-9a-f]{0,5}):[^:/\\\x00-\x1f\x7f]+\.(esm|esp|esl)$/i.test(value);
  // No supplied native callback can replace the source being admitted.
  [population,catalog,stage]=JSON.parse(JSON.stringify([population,catalog,stage]));
  if(!object(population) || !object(stage))fail();
  // The history is every identity the guild has: the load order's traders and
  // the townspeople the roster names (#9569), so its length is the roster's.
  const retirement=population.merchantRoster!==undefined,count=retirement?60:(stage&&Array.isArray(stage.history)?stage.history.length:-1);
  if(retirement && (!object(population.merchantRoster) || population.merchantRoster.version!==1 ||
      population.merchantRoster.worldMode!=='alpha' || Object.keys(population.merchantRoster).length!==2 ||
      JSON.stringify(population.merchantHistory)!==JSON.stringify(stage.history)))fail();
  if(!object(stage) || stage.version!==1 || !Array.isArray(stage.history) || stage.history.length<60 ||
      !Array.isArray(stage.merchants) || stage.merchants.length!==60 || !object(stage.tables) ||
      !object(stage.types) || !object(catalog) || catalog.count!==count || !object(catalog.byRef) ||
      Object.keys(catalog.byRef).length!==count || !object(population) || !Array.isArray(population.keep) ||
      !native || typeof native.resolveMerchant!=='function' ||
      typeof native.resolveItem!=='function') fail();
  const rows=new Map(),history=new Map(),selected=new Map(),coverage=new Set();
  for(const row of population.keep) {
    if(!Array.isArray(row) || rows.has(row[0]))fail();
    rows.set(row[0],row);
  }
  for(const pair of stage.history) {
    if(!Array.isArray(pair) || pair.length!==2 || !pair.every(identity) || history.has(pair[0]))fail();
    const row=rows.get(pair[0]);
    if(!retirement && !row || row && (row[6]!=='trader' || row[1]!==pair[1] || !own(catalog.byRef,pair[0])))fail();
    history.set(pair[0],pair[1]);
  }
  if(population.keep.filter(row=>row[6]==='trader').length!==count ||
      Object.keys(catalog.byRef).some(ref=>!history.has(ref)))fail();
  for(const merchant of stage.merchants) {
    if(!object(merchant) || Object.keys(merchant).sort().join(',')!=='base,bookHold,hold,reference,role' ||
        history.get(merchant.reference)!==merchant.base || !rows.has(merchant.reference) ||
        !own(catalog.byRef,merchant.reference) || selected.has(merchant.reference) ||
        !roles.includes(merchant.role) || !own(holds,merchant.bookHold) || holds[merchant.bookHold]!==merchant.hold ||
        catalog.byRef[merchant.reference].hold!==merchant.hold ||
        catalog.byRef[merchant.reference].bookHold!==merchant.bookHold || coverage.has(merchant.bookHold+':'+merchant.role))fail();
    selected.set(merchant.reference,merchant);coverage.add(merchant.bookHold+':'+merchant.role);
  }
  const items=new Set(),directions=['buy','sell','supply'];
  if(Object.keys(stage.tables).length!==6 || roles.some(role=>!own(stage.tables,role)))fail();
  for(const role of roles) {
    const table=stage.tables[role];
    if(!object(table) || Object.keys(table).sort().join(',')!=='buy,sell,supply')fail();
    for(const direction of directions) {
      const values=table[direction];
      if(!Array.isArray(values) || new Set(values).size!==values.length)fail();
      for(const desc of values) {
        if(!identity(desc) || parseInt(desc,16)===15 && desc.split(':')[1].toLowerCase()==='skyrim.esm' || !own(stage.types,desc) ||
            !['ALCH','AMMO','ARMO','BOOK','INGR','KEYM','MISC','SCRL','SLGM','WEAP'].includes(stage.types[desc]))fail();
        items.add(desc);
      }
    }
    if(table.supply.some(desc=>!table.buy.includes(desc)))fail();
  }
  const resolved=new Map(),ids=new Map();
  function remember(desc,id) {
    if(!Number.isInteger(id) || id<=0 || id>=0xff000000 || ids.has(id) && ids.get(id)!==desc)fail();
    ids.set(id,desc);resolved.set(desc,id);return id;
  }
  for(const merchant of selected.values()) remember(merchant.reference,native.resolveMerchant(merchant.reference,merchant.base));
  for(const desc of items) {
    const id=remember(desc,native.resolveItem(desc,stage.types[desc]));if(id===15)fail();
  }
  const roleTables={};
  for(const role of roles) {
    roleTables[role]={};
    for(const direction of directions)roleTables[role][direction]=stage.tables[role][direction].map(desc=>resolved.get(desc));
  }
  population.merchantRoles={};
  for(const merchant of selected.values()) {
    Object.assign(catalog.byRef[merchant.reference],{name:merchant.role,role:merchant.role});
    rows.get(merchant.reference)[13]=merchant.role;
    population.merchantRoles[merchant.reference]=merchant.role;
  }
  return {population,catalog,roleTables};
}
module.exports={prepareMerchantRoleStage};
return module.exports;})();
const MERCHANT_NATIVE = (function () { const module = {exports:{}};
'use strict';
// Bind an already isolated native reader. This creates no server or actors.
const apply=Reflect.apply;
function fail() {throw new Error('Native merchant ledger evidence cannot be verified.');}
function staticId(id) {return Number.isInteger(id) && id>0 && id<0xff000000;}
function createLedgerNativeValidators(mp) {
  const methods={};
  try {
    for(const key of ['getIdFromDesc','getDescFromId','lookupEspmRecordById','validateInventoryTransaction']) {
      const method=mp[key];
      if(typeof method!=='function')fail();
      methods[key]=method;
    }
  } catch(error) {fail();}
  const call=(key,...args)=>apply(methods[key],mp,args);
  function resolve(description) {
    if(typeof description!=='string' || !description)fail();
    const id=call('getIdFromDesc',description);
    if(!staticId(id) || call('getDescFromId',id)!==description)fail();
    return id;
  }
  function mapped(lookup,raw) {
    if(!staticId(raw) || typeof lookup.toGlobalRecordId!=='function')fail();
    const id=apply(lookup.toGlobalRecordId,lookup,[raw]);
    if(!staticId(id))fail();
    // Native light-slot mapping masks high local bits instead of rejecting them.
    const local=(id>>>24)===0xfe?id&0xfff:id&0xffffff;
    if((raw&0xffffff)!==local)fail();
    return id;
  }
  function winner(id,type) {
    const lookup=call('lookupEspmRecordById',id),record=lookup && lookup.record;
    if(!record || record.type!==type || mapped(lookup,record.id)!==id)fail();
    return lookup;
  }
  function resolveMerchant(reference,base) {
    try {
      const id=resolve(reference),baseId=resolve(base),placement=winner(id,'ACHR');
      const fields=placement.record.fields;
      if(!Array.isArray(fields))fail();
      const names=fields.filter(field=>field && field.type==='NAME');
      if(names.length!==1 || !(names[0].data instanceof Uint8Array) || names[0].data.byteLength!==4)fail();
      const data=names[0].data;
      const raw=Buffer.from(data.buffer,data.byteOffset,data.byteLength).readUInt32LE();
      if(mapped(placement,raw)!==baseId)fail();
      winner(baseId,'NPC_');
      return id;
    } catch(error) {fail();}
  }
  function validateInventory(snapshot) {
    try {if(call('validateInventoryTransaction',snapshot)!==true)fail();return true;}
    catch(error) {fail();}
  }
  function resolveItem(description,type) {
    try {
      if(!['ALCH','AMMO','ARMO','BOOK','INGR','KEYM','MISC','SCRL','SLGM','WEAP'].includes(type))fail();
      const id=resolve(description),record=winner(id,type).record;
      if(id===15 || !Number.isInteger(record.flags) || record.flags<0 || record.flags>0xffffffff || record.flags & 0x20 ||
          ['ARMO','WEAP'].includes(type) && record.flags & 4)fail();
      return id;
    } catch(error) {fail();}
  }
  return Object.freeze({resolveMerchant,resolveItem,validateInventory});
}
module.exports={createLedgerNativeValidators};
return module.exports;})();
const QUEST_FISHING_SOURCES = (function () { const module = {exports:{}};
'use strict';
const apply=Reflect.apply;
const vector=v=>Array.isArray(v)&&v.length===3&&[0,1,2].every(i=>Number.isFinite(v[i]));
const distance=(a,b)=>a.reduce((sum,n,i)=>sum+(n-b[i])**2,0);
const staticId=id=>Number.isInteger(id)&&id>0&&id<0xff000000;
function createQuestSources(mp,input,contract) {
 const fail=()=>{throw new Error('Quest '+contract.label+' source evidence cannot be verified.');};
 const methods={};
 for(const key of ['get','getIdFromDesc','getDescFromId','lookupEspmRecordById']) {
  if(typeof mp[key]!=='function')fail();methods[key]=mp[key];
 }
 const call=(name,...args)=>apply(methods[name],mp,args);
 function resolve(desc) {
  if(typeof desc!=='string'||!desc)fail();const id=call('getIdFromDesc',desc);
  if(!staticId(id)||call('getDescFromId',id)!==desc)fail();return id;
 }
 function mapped(lookup,raw) {
  if(!staticId(raw)||typeof lookup.toGlobalRecordId!=='function')fail();
  const id=apply(lookup.toGlobalRecordId,lookup,[raw]);
  if(!staticId(id)||(raw&0xffffff)!==((id>>>24)===0xfe?id&0xfff:id&0xffffff))fail();
  return id;
 }
 function winner(id,type) {
  const lookup=call('lookupEspmRecordById',id),r=lookup&&lookup.record;
  if(!r||r.type!==type||mapped(lookup,r.id)!==id||!Number.isInteger(r.flags)||r.flags<0||r.flags>0xffffffff||
    r.flags&0x820)fail();return lookup;
 }
 function emptyPetty(lookup) {
  for(const [tag,value] of [['SOUL',0],['SLCP',1]]) {
   const fields=(lookup.record.fields||[]).filter(f=>f&&f.type===tag);
   if(fields.length!==1||!(fields[0].data instanceof Uint8Array)||fields[0].data.byteLength!==1||fields[0].data[0]!==value)fail();
  }
 }
 function produce(lookup,row) {
  const fields=(lookup.record.fields||[]).filter(f=>f&&f.type==='PFIG');
  if(fields.length!==1||!(fields[0].data instanceof Uint8Array)||fields[0].data.byteLength!==4)fail();
  const data=fields[0].data,raw=Buffer.from(data.buffer,data.byteOffset,4).readUInt32LE();
  if(mapped(lookup,raw)!==row.itemId)fail();
 }
 function token(lookup) {
  const fields=(lookup.record.fields||[]).filter(f=>f&&f.type==='DATA');
  if(fields.length!==1||!(fields[0].data instanceof Uint8Array)||fields[0].data.byteLength!==8)fail();
  const bytes=fields[0].data,data=Buffer.from(bytes.buffer,bytes.byteOffset,8);
  if(data.readUInt32LE()!==0||data.readFloatLE(4)!==0)fail();
 }
 const byId=new Map(),byDesc=new Set();
 if(!Array.isArray(input)||input.length!==contract.count)fail();
 for(const original of input) {
  const row=JSON.parse(JSON.stringify(original));
  if(!vector(original.position)||row.itemType!==contract.itemType||row.rank!==contract.rank||row.returnMinutes!==contract.returnMinutes||byDesc.has(row.reference))fail();
  if(contract.retrieval&&(!['CONT','ACTI'].includes(row.baseType)||!['WRLD','CELL'].includes(row.spaceType)||
    !row.provenance||!Number.isInteger(row.provenance.fileIndex)||row.provenance.fileIndex<0||
    !/^[a-f0-9]{64}$/.test(row.provenance.recordSha256)))fail();
  const id=resolve(row.reference),base=resolve(row.base),item=resolve(row.item),world=resolve(row.world);
  if(item===15||byId.has(id)||contract.vanillaIds&&id!==parseInt(row.reference.split(':')[0],16))fail();
  winner(base,contract.retrieval?row.baseType:contract.baseType);const itemRecord=winner(item,contract.itemType);
  winner(world,contract.retrieval?row.spaceType:'WRLD');
  if(contract.emptyPetty)emptyPetty(itemRecord);
  if(contract.retrieval)token(itemRecord);
  byId.set(id,{...row,id,baseId:base,itemId:item,worldId:world});byDesc.add(row.reference);
 }
 function source(row) {
  const baseRecord=winner(row.baseId,contract.retrieval?row.baseType:contract.baseType);
  winner(row.worldId,contract.retrieval?row.spaceType:'WRLD');
  if(contract.produce)produce(baseRecord,row);
  const itemRecord=winner(row.itemId,contract.itemType);
  if(contract.emptyPetty)emptyPetty(itemRecord);
  if(contract.retrieval)token(itemRecord);
  if(call('getDescFromId',row.id)!==row.reference||call('get',row.id,'isDisabled')!==false||
    call('get',row.id,'baseDesc')!==row.base)return false;
  const placement=winner(row.id,'REFR'),names=(placement.record.fields||[]).filter(f=>f&&f.type==='NAME');
  if(contract.retrieval) {
   const record=placement.record;
   if(placement.fileIndex!==row.provenance.fileIndex||record.id!==row.provenance.rawId)return false;
   const nativeFields=(record.fields||[]).map(f=>{
    if(!f||typeof f.type!=='string'||!(f.data instanceof Uint8Array))fail();
    return [f.type,Buffer.from(f.data.buffer,f.data.byteOffset,f.data.byteLength).toString('hex')];
   });
   const hash=require('node:crypto').createHash('sha256').update(JSON.stringify([record.type,record.id,record.flags,nativeFields])).digest('hex');
   if(hash!==row.provenance.recordSha256)return false;
  }
  if(names.length!==1||!(names[0].data instanceof Uint8Array)||names[0].data.byteLength!==4)return false;
  const bytes=names[0].data,raw=Buffer.from(bytes.buffer,bytes.byteOffset,bytes.byteLength).readUInt32LE();
  if(mapped(placement,raw)!==row.baseId)return false;
  const transforms=(placement.record.fields||[]).filter(f=>f&&f.type==='DATA');
  if(transforms.length!==1||!(transforms[0].data instanceof Uint8Array)||transforms[0].data.byteLength!==24)return false;
  const transform=Buffer.from(transforms[0].data.buffer,transforms[0].data.byteOffset,24);
  const values=Array.from({length:6},(_,i)=>transform.readFloatLE(i*4));
  if(!values.every(Number.isFinite)||distance(values.slice(0,3),row.position)>0.01**2)return false;

  const loc=call('get',row.id,'locationalData');
  return !!loc&&loc.cellOrWorldDesc===row.world&&vector(loc.pos)&&distance(loc.pos,row.position)<=128**2;
 }
 for(const row of byId.values()) {
  if(!source(row))fail();
 }
 return Object.freeze({contains:desc=>byDesc.has(desc),locations() {
  return Array.from(byId.values()).filter(row=>{try{return source(row);}catch(error){return false;}})
   .map(row=>({reference:row.reference,cell:row.world,position:row.position.slice()}));
 },verify(actor,ref) {
  try {
   const row=byId.get(ref);if(!row||!source(row))return false;
   const actorLoc=call('get',actor,'locationalData'),loc=call('get',ref,'locationalData');
   return !!actorLoc&&actorLoc.cellOrWorldDesc===row.world&&vector(actorLoc.pos)&&!!loc&&loc.cellOrWorldDesc===row.world&&vector(loc.pos)&&distance(loc.pos,row.position)<=128**2&&
    distance(actorLoc.pos,loc.pos)<=400**2;
  }catch(error){return false;}
 }});
}
function createQuestFishingSources(mp,input) {
 return createQuestSources(mp,input,{label:'fishing',count:3,baseType:'FLOR',itemType:'INGR',rank:'expert',returnMinutes:60});
}
function createQuestHarvestSources(mp,input) {
 return createQuestSources(mp,input,{label:'harvest',count:8,baseType:'ACTI',itemType:'INGR',rank:'novice',returnMinutes:10,vanillaIds:true});
}
function createQuestGeodeSources(mp,input) {
 return createQuestSources(mp,input,{label:'geode',count:6,baseType:'ACTI',itemType:'SLGM',rank:'novice',returnMinutes:30,vanillaIds:true,emptyPetty:true});
}
function createQuestLongfinSources(mp,input) {
 return createQuestSources(mp,input,{label:'longfin',count:8,baseType:'FLOR',itemType:'INGR',rank:'master',returnMinutes:240,produce:true});
}
function createQuestRetrievalSources(mp,input) {
 return createQuestSources(mp,input,{label:'retrieval',count:7,itemType:'MISC',retrieval:true});
}
function createQuestOrchardSources(mp,input) {
 return createQuestSources(mp,input,{label:'orchard',count:10,baseType:'FLOR',itemType:'ALCH',rank:'expert',returnMinutes:0,produce:true});
}
module.exports={createQuestOrchardSources,createQuestFishingSources,createQuestHarvestSources,createQuestGeodeSources,createQuestLongfinSources,createQuestRetrievalSources};
return module.exports;})();
const QUEST_ITEMS = (function () { const module = {exports:{}};
'use strict';
/*
  WHICH ITEMS ARE QUEST ITEMS (#4915). The seven quest tokens in
  Thornswood-Content.esp, 17000 to 17006, and the dragon claws people take
  where they lie: Folgunthur's Ivory Claw and the seven of #8492. An item is one of
  them or it is not, so the answer comes from its record and no other test.

  The engine names a form with mp.getDescFromId: "<id>:<plugin>" for a
  form a plugin holds, and the bare id for a form made while the server runs
  (FormDesc::FromFormId gives a form at 0xff000000 and up no file, and
  FormDesc::ToString prints only the id then), which is what a brewed potion
  or a poison mixed at the lab is. Such a form is in no plugin, so it is not
  one of the seven. Refusing every name without a plugin made each of those
  bottles a quest item, and nothing could store, drop, take, trade or load it.

  Still refused: an id that is no form id, and a lookup that throws or answers
  with something that is no form name, because then which item it is is not
  known, and a quest token must never get through for that.
*/
function createQuestItemPolicy(mp) {
 if(!mp||typeof mp.getDescFromId!=='function')throw new Error('Quest item identity lookup is unavailable');
 const lookup=mp.getDescFromId;
 const tokens=new Set(Array.from({length:7},(_,i)=>(0x17000+i).toString(16)+':thornswood-content.esp'));
 // Ivory, iron, ebony, ruby, emerald, glass, coral, sapphire.
 for(const claw of ['ab7bb','8cdfa','5af48','4b56c','ed417','7c260','b634c','663d7'])tokens.add(claw+':skyrim.esm');
 return Object.freeze({blocked(baseId) {
  if(!Number.isInteger(baseId)||baseId<=0||baseId>0xffffffff)return true;
  try {
   const desc=Reflect.apply(lookup,mp,[baseId]);
   const named=typeof desc==='string'?/^([0-9a-f]{1,8})(:[^:\0\r\n]+\.(?:esm|esp|esl))?$/i.exec(desc):null;
   if(!named)return true;
   return !!named[2]&&tokens.has(parseInt(named[1],16).toString(16)+named[2].toLowerCase());
  }catch(error){return true;}
 }});
}
module.exports={createQuestItemPolicy};
return module.exports;})();
const QUEST_MAMMOTH_SOURCES = (function () { const module = {exports:{}};
'use strict';
const apply=Reflect.apply;
const point=v=>Array.isArray(v)&&v.length===3&&[0,1,2].every(i=>Number.isFinite(v[i]));
const distance=(a,b)=>a.reduce((sum,n,i)=>sum+(n-b[i])**2,0);
const revision=v=>typeof v==='string'&&/^[1-9][0-9]{0,19}$/.test(v)&&(v.length<20||v<='18446744073709551615');
function createQuestMammothSources(mp,population) {
 const fail=()=>{throw new Error('Mammoth source evidence cannot be verified.');};
 const methods={};
 for(const key of ['get','getIdFromDesc','getDescFromId','lookupEspmRecordById','getNpcAIState']) {
  if(!mp||typeof mp[key]!=='function')fail();methods[key]=mp[key];
 }
 const call=(key,...args)=>apply(methods[key],mp,args),byId=new Map();
 const refs=['33fa6:Skyrim.esm','846ea:Skyrim.esm','846eb:Skyrim.esm'];
 const originalPositions=[[519.6705932617188,3950.623291015625,-5856],
  [-1923.1177978515625,3608.172119140625,-6275.24169921875],[-1810.09521484375,2847.945556640625,-6141.3271484375]];
 for(const [index,ref] of refs.entries()) {
  const matches=population&&Array.isArray(population.keep)?population.keep.filter(r=>r[0]===ref):[];
  if(matches.length!==1)fail();const row=JSON.parse(JSON.stringify(matches[0]));
  if(row[1]!=='dd641:Skyrim.esm'||row[2]!=='3c:Skyrim.esm'||!point(row[3])||distance(row[3],originalPositions[index])!==0||row[4]!==[2048,1536,1536][index]||
    row[5]!==240||row[6]!=='animal'||row[12]!=='mammoth')fail();
  const id=call('getIdFromDesc',ref);
  if(id!==parseInt(ref,16)||call('getDescFromId',id)!==ref)fail();
  byId.set(id,row);
 }
 // Thornswood-Last.esp places every NPC and animal the catalogue keeps
 // initially disabled (0x800), so no person's own game draws one, and the
 // server makes them all the same (#8886). So the placement of a kept mammoth
 // is refused only when it is deleted (0x20); whether its body is on is asked
 // of the server's copy in read() (#9850).
 function placement(id,row) {
  const lookup=call('lookupEspmRecordById',id),record=lookup&&lookup.record;
  if(!record||record.type!=='ACHR'||record.id!==id||!Number.isInteger(record.flags)||record.flags<0||record.flags>0xffffffff||record.flags&0x20||
    typeof lookup.toGlobalRecordId!=='function')return false;
  const fields=record.fields||[],names=fields.filter(f=>f.type==='NAME'),transforms=fields.filter(f=>f.type==='DATA');
  if(names.length!==1||transforms.length!==1||!(names[0].data instanceof Uint8Array)||names[0].data.byteLength!==4||
    !(transforms[0].data instanceof Uint8Array)||transforms[0].data.byteLength!==24)return false;
  const name=Buffer.from(names[0].data.buffer,names[0].data.byteOffset,4).readUInt32LE();
  const base=apply(lookup.toGlobalRecordId,lookup,[name]),baseLookup=call('lookupEspmRecordById',base);
  const baseRecord=baseLookup&&baseLookup.record;
  if(call('getDescFromId',base)!==row[1]||!baseRecord||baseRecord.type!=='NPC_'||
    !Number.isInteger(baseRecord.flags)||baseRecord.flags<0||baseRecord.flags>0xffffffff||baseRecord.flags&0x820||
    typeof baseLookup.toGlobalRecordId!=='function'||apply(baseLookup.toGlobalRecordId,baseLookup,[baseRecord.id])!==base)return false;
  const bytes=transforms[0].data,data=Buffer.from(bytes.buffer,bytes.byteOffset,24);
  const values=Array.from({length:6},(_,i)=>data.readFloatLE(i*4));
  return values.every(Number.isFinite)&&distance(values.slice(0,3),row[3])<=0.01**2;
 }
 for(const [id,row] of byId)if(!placement(id,row))fail();
 function read(actor,id) {
  try {
   const row=byId.get(id);if(!row||!placement(id,row)||call('getDescFromId',id)!==row[0])return null;
   const ai=JSON.parse(JSON.stringify(call('getNpcAIState',id)));
   if(!ai||ai.isHuman!==false||ai.isServerControlled!==true||ai.isDisabled===true||ai.isDead!==true||
     !Number.isInteger(ai.profileId)||ai.profileId>=0||!Number.isSafeInteger(ai.lifeGeneration)||ai.lifeGeneration<0||
     !revision(ai.runtimeLifeIdentity)||!point(ai.pos)||distance(ai.pos,row[3])>row[4]**2||
     ai.pos[0]<-2500||ai.pos[0]>1000||ai.pos[1]<2000||ai.pos[1]>4500||
     call('get',id,'baseDesc')!==row[1]||call('get',id,'worldOrCellDesc')!==row[2])return null;
   const loc=call('get',actor,'locationalData');
   if(!loc||loc.cellOrWorldDesc!==row[2]||!point(loc.pos)||distance(loc.pos,ai.pos)>400**2)return null;
   const final=call('getNpcAIState',id);
   if(!final||final.profileId!==ai.profileId||final.lifeGeneration!==ai.lifeGeneration||final.runtimeLifeIdentity!==ai.runtimeLifeIdentity||
     final.isHuman!==false||final.isServerControlled!==true||final.isDisabled===true||final.isDead!==true||
     !point(final.pos)||distance(final.pos,ai.pos)!==0)return null;
   return {ref:row[0],life:ai.lifeGeneration,body:ai.runtimeLifeIdentity};
  }catch(error){return null;}
 }
 return Object.freeze({contains:ref=>refs.includes(ref),locations() {
  return Array.from(byId.entries()).filter(([id,row])=>{try{return placement(id,row);}catch(error){return false;}})
   .map(([,row])=>({reference:row[0],cell:row[2],position:row[3].slice()}));
 },read,verify(actor,id,expected) {
  const body=read(actor,id);return !!body&&!!expected&&body.ref===expected.ref&&body.life===expected.life&&body.body===expected.body;
 }});
}
module.exports={createQuestMammothSources};
return module.exports;})();
const QUEST_HUNT_BUNDLES = (function () { const module = {exports:{}};
'use strict';
const refs=new Set(['33fa6:Skyrim.esm','846ea:Skyrim.esm','846eb:Skyrim.esm']);
const items=['3ad6c:Skyrim.esm','669a4:Skyrim.esm'];
const object=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const clone=v=>JSON.parse(JSON.stringify(v));
function readMammothDraw(entry) {
 try {
  if(!object(entry)||!Number.isInteger(entry.drawn)||entry.drawn<0||entry.drawn>3||entry.kills!==0||entry.itemDesc!==null||
    !Array.isArray(entry.bundles)||entry.bundles.length!==entry.drawn)return null;
  const seen=new Set();
  for(const row of entry.bundles) {
   if(!object(row)||!refs.has(row.ref)||!Number.isSafeInteger(row.life)||row.life<0||
     typeof row.body!=='string'||!/^[1-9][0-9]{0,19}$/.test(row.body)||row.body.length===20&&row.body>'18446744073709551615'||
     !Array.isArray(row.goods)||row.goods.length!==2||[0,1].some(i=>!Number.isInteger(row.goods[i])||row.goods[i]<1||row.goods[i]>5))return null;
   const key=JSON.stringify([row.ref,row.life,row.body]);
   if(seen.has(key))return null;seen.add(key);
  }
  return clone(entry);
 }catch(error){return null;}
}
function appendMammothDraw(entry,body) {
 const before=readMammothDraw(entry),one=readMammothDraw({drawn:1,kills:0,itemDesc:null,bundles:[body]});
 if(!before||!one||before.drawn>=3)return {ok:false};
 before.drawn++;before.bundles.push(one.bundles[0]);
 return readMammothDraw(before)?{ok:true,next:before}:{ok:false};
}
function changes(rows) {
 const totals=[0,0];rows.forEach(row=>row.goods.forEach((n,i)=>{totals[i]+=n;}));
 return items.flatMap((item,i)=>totals[i]?[{item,count:-totals[i]}]:[]);
}
function mammothReturn(entry) {
 const value=readMammothDraw(entry);
 return value&&value.drawn>0?{ok:true,changes:changes(value.bundles.slice(0,1))}:{ok:false};
}
function mammothAbandon(entry) {
 const value=readMammothDraw(entry);
 return value?{ok:true,changes:changes(value.bundles)}:{ok:false};
}
module.exports={readMammothDraw,appendMammothDraw,mammothReturn,mammothAbandon};
return module.exports;})();
const ORCHARD_PLOTS = (function () { const module = {exports:{}};
'use strict';
const clone=value=>JSON.parse(JSON.stringify(value));
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
function createOrchardPlots(storage,references) {
 if(!storage||storage.durable!==true||!Array.isArray(references)||references.length!==10||new Set(references).size!==10)
  throw Error('Orchard plot storage is unavailable');
 let active=true,busy=false,doc=storage.load();
 function validPlot(value) {
  if(value===null)return true;
  if(!value||Array.isArray(value)||typeof value!=='object'||
   !Number.isSafeInteger(value.by)||value.by<0||typeof value.crop!=='string'||
   !Number.isSafeInteger(value.at)||value.at<0||!Number.isSafeInteger(value.ms)||value.ms<0||
   !Number.isInteger(value.step)||value.step<0||value.step>3)return false;
  return value.crop==='' ? value.by===0&&value.at===0&&value.ms===0&&value.step===0 :
   value.crop==="141081:JK's Whiterun's Outskirts.esp"&&value.by>0&&value.at>0&&value.ms>0;
 }
 if(!doc||doc.version!==1||!doc.entries||Array.isArray(doc.entries)||
  Object.keys(doc.entries).length!==10||!references.every(ref=>Object.hasOwn(doc.entries,ref)&&validPlot(doc.entries[ref])))
  throw Error('Orchard plots cannot be verified');
 doc=clone(doc);
 function usable() {return active&&(!storage.current||storage.current());}
 function read(ref) {
  if(!usable()||busy||!Object.hasOwn(doc.entries,ref))throw Error('Orchard plots are unavailable');
  return clone(doc.entries[ref]);
 }
 function save(next) {
  try {
   if(!usable()||storage.save(clone(next))!==true||!usable())throw Error('Orchard save acknowledgement is unavailable');
   doc=clone(next);return true;
  }catch(error){active=false;return false;}
 }
 function write(ref,value) {
  if(!usable()||busy||!Object.hasOwn(doc.entries,ref)||!validPlot(value))return false;
  busy=true;
  try {const next=clone(doc);next.entries[ref]=clone(value);return save(next);}
  finally {busy=false;}
 }
 function compareWrite(ref,expected,value) {
  if(!usable()||busy||!Object.hasOwn(doc.entries,ref)||!same(doc.entries[ref],expected))return false;
  return write(ref,value);
 }
 function sow(ref,value) {
  if(!usable()||busy||!Object.hasOwn(doc.entries,ref)||doc.entries[ref]&&doc.entries[ref].crop!=='')return false;
  return write(ref,value);
 }
 function sowWithSeed(ref,expected,value,eligible,seed) {
  if(!usable()||busy||!Object.hasOwn(doc.entries,ref)||!validPlot(value)||!value.crop||
   !same(doc.entries[ref],expected)||expected&&expected.crop!=='')return false;
  busy=true;
  try {
   if(!eligible()||!usable())return false;
   let paid;
   try {paid=seed(()=>usable()&&eligible()&&usable()&&same(doc.entries[ref],expected));}
   catch(error){active=false;return false;}
   if(paid!==true){if(paid!==false)active=false;return false;}
   if(!usable()||!eligible()||!same(doc.entries[ref],expected))return false;
   const next=clone(doc);next.entries[ref]=clone(value);return save(next);
  }finally{busy=false;}
 }
 function harvest(ref,expected,eligible,award) {
  if(!usable()||busy||!Object.hasOwn(doc.entries,ref)||!same(doc.entries[ref],expected))return false;
  busy=true;
  try {
   if(!eligible()||!usable()||!same(doc.entries[ref],expected))return false;
   const next=clone(doc),reserved={by:0,crop:'',at:0,ms:0,step:0};
   next.entries[ref]=reserved;
   if(!save(next))return false;
   let paid;
   try {paid=award(()=>usable()&&eligible()&&usable()&&same(doc.entries[ref],reserved));}
   catch(error){active=false;return false;}
   if(paid===true)return usable();
   if(paid!==false){active=false;return false;}
   if(!usable()||!same(doc.entries[ref],reserved))return false;
   const restored=clone(doc);restored.entries[ref]=clone(expected);save(restored);
   return false;
  }finally {busy=false;}
 }
 return Object.freeze({read,write,compareWrite,sow,sowWithSeed,harvest,available:usable,shutdown(){active=false;}});
}
function createOrchardStorage(fs,path,settings,writeWhole,references) {
 if(typeof writeWhole!=='function')throw Error('Durable orchard writes are unavailable');
 const dir=path.resolve(settings.privDir||'private'),served=path.resolve(settings.dataDir||'data');
 const file=path.join(dir,'orchard-plots.json'),marker=file+'.initialized';
 function real(input) {
  let found=input;const tail=[];
  while(!fs.existsSync(found)){const parent=path.dirname(found);if(parent===found)throw Error('Orchard path unavailable');tail.unshift(path.basename(found));found=parent;}
  return path.resolve(fs.realpathSync(found),...tail);
 }
 function privacy() {
  const relative=path.relative(real(served),real(dir));
  if(!relative||relative!=='..'&&!relative.startsWith('..'+path.sep)&&!path.isAbsolute(relative))throw Error('Orchard state must be private');
 }
 const checksum=doc=>require('node:crypto').createHash('sha256').update(JSON.stringify([doc.version,doc.entries])).digest('hex');
 function save(doc) {
  privacy();writeWhole(file,JSON.stringify({version:doc.version,entries:doc.entries,sha256:checksum(doc)}));return true;
 }
 function load() {
  privacy();
  if(!fs.existsSync(file)) {
   if(fs.existsSync(marker))throw Error('Saved orchard plots are missing');
   save({version:1,entries:Object.fromEntries(references.map(ref=>[ref,null]))});
  }
  const doc=JSON.parse(fs.readFileSync(file,'utf8'));
  if(!doc||doc.sha256!==checksum(doc))throw Error('Saved orchard plots are damaged');
  if(!fs.existsSync(marker))writeWhole(marker,'1');
  return {version:doc.version,entries:doc.entries};
 }
 return {load,save,durable:true};
}
module.exports={createOrchardPlots,createOrchardStorage};
return module.exports;})();
const SCENE_BUDGET = (function () { const module = {exports:{}};
'use strict';
// Pure projection. Only the caller's fenced native CAS
// can commit this state together with original quest terms and any reward.
var DAY = 86400000, LIMIT = 150;
function integer(n, min) { return Number.isSafeInteger(n) && n >= min; }
function gold(n) { return integer(n, 10) && n <= LIMIT; }
function id(s) {
  return typeof s === 'string' && s.length <= 48 && s.slice(0, 2) === 'q-' &&
    !/[^a-z0-9-]|--|-$/.test(s);
}
function object(value) {
  return !!value && typeof value === 'object' && !Array.isArray(value) &&
    (Object.getPrototypeOf(value) === Object.prototype || Object.getPrototypeOf(value) === null);
}
function data(value, key) {
  var d = Object.getOwnPropertyDescriptor(value, key);
  return d && d.enumerable && Object.prototype.hasOwnProperty.call(d, 'value') ? d.value : undefined;
}
function shape(value, fields) {
  return object(value) && Reflect.ownKeys(value).length === fields.length && fields.every(function(key) {
    return data(value, key) !== undefined;
  });
}
function array(value, length) {
  return Array.isArray(value) && Object.getPrototypeOf(value) === Array.prototype &&
    value.length === length && Reflect.ownKeys(value).length === length + 1;
}
function read(raw) {
  if (!shape(raw, ['v', 'clock', 'serial', 'held', 'paid']) || data(raw, 'v') !== 1) return null;
  var clock = data(raw, 'clock'), serial = data(raw, 'serial'), held = data(raw, 'held'), paid = data(raw, 'paid');
  if (!integer(clock, 1) || !integer(serial, 0) || !object(held) ||
      !Array.isArray(paid) || paid.length > 15 || !array(paid, paid.length)) return null;
  var keys = Reflect.ownKeys(held), copy = {v: 1, clock: clock, serial: serial, held: {}, paid: []};
  if (keys.length > 3 || serial < keys.length + paid.length) return null;
  var tokens = [], used = 0, last = 0;
  for (var i = 0; i < keys.length; i++) {
    var key = keys[i], row = typeof key === 'string' ? data(held, key) : undefined;
    if (!id(key) || !shape(row, ['gold', 'at', 'token'])) return null;
    var amount = data(row, 'gold'), at = data(row, 'at'), token = data(row, 'token');
    if (!gold(amount) || !integer(at, 1) || at > clock || !integer(token, 1) || token > serial || tokens.indexOf(token) >= 0) return null;
    tokens.push(token); used += amount;
    copy.held[key] = {gold: amount, at: at, token: token};
  }
  for (var j = 0; j < paid.length; j++) {
    var pair = data(paid, String(j));
    if (!array(pair, 2)) return null;
    var stamp = data(pair, '0'), value = data(pair, '1');
    if (!integer(stamp, 1) || stamp > clock || stamp < last || !gold(value)) return null;
    last = stamp;
    if (stamp > clock - DAY) used += value;
    copy.paid.push([stamp, value]);
  }
  return used <= LIMIT ? copy : null;
}
function prepare(raw, now) {
  if (!integer(now, 1)) return {ok: false, why: 'time'};
  var next = raw === undefined ? {v: 1, clock: now, serial: 0, held: {}, paid: []} : read(raw);
  if (!next) return {ok: false, why: 'state'};
  if (now < next.clock) return {ok: false, why: 'time'};
  next.paid = next.paid.filter(function(pair) { return pair[0] > now - DAY; });
  next.clock = now;
  return {ok: true, next: next};
}
function inspect(raw, now) {
  var result = prepare(raw, now);
  if (!result.ok) return result;
  var next = result.next, keys = Object.keys(next.held);
  var paid = next.paid.reduce(function(n, pair) { return n + pair[1]; }, 0);
  var reserved = keys.reduce(function(n, key) { return n + next.held[key].gold; }, 0);
  return {ok: true, paidGold: paid, reservedGold: reserved, availableGold: LIMIT - paid - reserved, openCount: keys.length};
}
function reserve(raw, key, amount, now) {
  if (!id(key) || !gold(amount)) return {ok: false, why: 'request'};
  var result = prepare(raw, now);
  if (!result.ok) return result;
  var next = result.next, view = inspect(next, now);
  if (Object.prototype.hasOwnProperty.call(next.held, key)) return {ok: false, why: 'open'};
  if (view.openCount >= 3) return {ok: false, why: 'open-limit'};
  if (view.availableGold < amount) return {ok: false, why: 'allowance'};
  if (next.serial === Number.MAX_SAFE_INTEGER) return {ok: false, why: 'counter'};
  var token = ++next.serial;
  next.held[key] = {gold: amount, at: now, token: token};
  return {ok: true, next: next, token: token};
}
function resize(raw, key, token, amount, now) {
  if (!id(key) || !integer(token, 1) || !gold(amount)) return {ok: false, why: 'request'};
  var result = prepare(raw, now);
  if (!result.ok) return result;
  var next = result.next, row = next.held[key];
  if (!row || row.token !== token) return {ok: false, why: 'reservation'};
  if (inspect(next, now).availableGold + row.gold < amount) return {ok: false, why: 'allowance'};
  row.gold = amount;
  return {ok: true, next: next};
}
function close(raw, key, token, now, pay) {
  if (!id(key) || !integer(token, 1)) return {ok: false, why: 'request'};
  var result = prepare(raw, now);
  if (!result.ok) return result;
  var next = result.next, row = next.held[key];
  if (!row || row.token !== token) return {ok: false, why: 'reservation'};
  delete next.held[key];
  if (pay) next.paid.push([now, row.gold]);
  return {ok: true, next: next, gold: pay ? row.gold : 0};
}
module.exports = Object.freeze({reserve: reserve, inspect: inspect, resize: resize,
  complete: function(raw, key, token, now) { return close(raw, key, token, now, true); },
  cancel: function(raw, key, token, now) { return close(raw, key, token, now, false); }});
return module.exports;})();
'use strict';

var GOLD_BASE = 15;
var REACH = 400;
var SUPPLY_COUNT = 5;
var SUPPLY_WAIT = 6 * 60 * 60 * 1000;
var MAX_GOLD = 2147483647;
var MAX_COUNT = 100000;

var BOOK_HOLD = {
  Whiterun: 'whiterun',
  Haafingar: 'solitude',
  'the Rift': 'riften',
  'the Reach': 'markarth',
  Eastmarch: 'windhelm',
  Falkreath: 'falkreath',
  Hjaalmarch: 'morthal',
  'the Pale': 'dawnstar',
  Winterhold: 'winterhold',
  Solstheim: 'ravenrock'
};

function bookHoldOf(hold) {
  if (!hold || hold === 'no hold') return null;
  return BOOK_HOLD[hold] || null;
}

function loadGuildSites() {
  if (typeof MERCHANT_GUILD_SITES !== 'undefined') return MERCHANT_GUILD_SITES;
  var fs = require('fs');
  var path = require('path');
  var file = path.join(__dirname, 'data', 'guild-sites.json');
  var doc = JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
  if (!doc || !Array.isArray(doc.sites) || doc.sites.length !== 10) {
    throw new Error('Each hold needs one guild site.');
  }
  return doc.sites;
}

var GUILD_SITES = loadGuildSites();

function guildSite(bookHold) {
  for (var i = 0; i < GUILD_SITES.length; i++) {
    if (GUILD_SITES[i].bookHold === bookHold) return GUILD_SITES[i];
  }
  return null;
}

var SETTLEMENT = typeof MERCHANT_SETTLEMENT !== 'undefined' ? MERCHANT_SETTLEMENT : require('./merchant-settlement');
var COMMISSION_STATE=typeof MERCHANT_COMMISSION_STATE!=='undefined'?MERCHANT_COMMISSION_STATE:require('./merchant-commission-state');
var COMMISSIONS=typeof MERCHANT_COMMISSIONS!=='undefined'?MERCHANT_COMMISSIONS:require('./merchant-commissions');
var QUEST_TRANSFER = typeof QUEST_TRANSACTIONS !== 'undefined' ? QUEST_TRANSACTIONS : require('./quest-transactions');

function createRolePermissions(places, tables) {
  var roles = ['Smith','Woodworker','Tailor','Enchanter','Cook','Alchemist'];
  var directions = ['buy','sell','supply'], compiled = new Map(), bindings = new Map();
  if (tables !== undefined) {
    if (!tables || typeof tables !== 'object' || Array.isArray(tables) ||
        Object.keys(tables).length !== roles.length || roles.some(function (role) {
          return !Object.prototype.hasOwnProperty.call(tables, role);
        })) throw new Error('The six merchant role tables are required.');
    roles.forEach(function (role) {
      var table = tables[role], copy = Object.create(null);
      if (!table || typeof table !== 'object' || Array.isArray(table) || Object.keys(table).length !== 3)
        throw new Error('Invalid merchant role table.');
      directions.forEach(function (direction) {
        var values = table[direction], ids = new Set();
        if (!Object.prototype.hasOwnProperty.call(table,direction) || !Array.isArray(values))
          throw new Error('Each role needs buy, sell and supply permissions.');
        for (var i=0;i<values.length;i++) {
          var id=values[i];
          if (!Number.isInteger(id) || id<=0 || id>=0xff000000 || id===GOLD_BASE || ids.has(id))
            throw new Error('Invalid or duplicate role item permission.');
          ids.add(id);
        }
        copy[direction]=ids;
      });
      copy.supply.forEach(function (id) {
        if (!copy.buy.has(id)) throw new Error('Role supplies must be permitted purchases.');
      });
      copy.role=role;
      compiled.set(role,copy);
    });
  }
  Object.keys(places).forEach(function (reference) {
    var place=places[reference], table=null;
    if (place && Object.prototype.hasOwnProperty.call(place,'role')) {
      table=compiled.get(place.role);
      if (!table) throw new Error('A merchant role requires its verified item tables.');
    }
    bindings.set(reference,table);
  });
  var permits = function (reference,direction,baseId) {
    if (!bindings.has(reference)) return false;
    var table=bindings.get(reference);
    return table===null || table[direction].has(baseId);
  };
  permits.roleOf=function (reference) {
    if (!bindings.has(reference)) return null;
    var table=bindings.get(reference);
    return table===null ? '' : table.role;
  };
  return permits;
}

function createNativeMerchantTransfer(mp) {
  var transfer = {
    available: function () {
      return !!mp && ['validateInventoryTransaction','compareAndSetInventory','getInventoryReceipt','getSavedInventoryReceipt',
        'getNpcAIState','getDescFromId','getIdFromDesc','get'].every(function (key) { return typeof mp[key] === 'function'; });
    },
    identity: function (id) {
      var ai = mp.getNpcAIState(id);
      if (!ai || !ai.isHuman || !Number.isInteger(ai.profileId) || ai.profileId <= 0) return null;
      return {desc:mp.getDescFromId(id),profileId:ai.profileId};
    },
    resolve: function (desc) { return mp.getIdFromDesc(desc); },
    inventory: function (id) { return mp.get(id, 'inventory'); },
    validate: function (snapshot) { return mp.validateInventoryTransaction(snapshot); },
    receipt: function (id) { return mp.getInventoryReceipt(id); },
    saved: function (id) { return mp.getSavedInventoryReceipt(id); },
    cas: function (id, expected, receipt, next, sequence, profile) {
      return mp.compareAndSetInventory(id, expected, receipt, next, sequence, profile);
    }
  };
  if(mp && typeof mp.compareAndSetInventoryAndProperty==='function' && typeof mp.getActorRuntimeIdentity==='function') {
    if ('validateInventoryAdmission' in mp && typeof mp.validateInventoryAdmission === 'function') {
      transfer.admit = function(id, next) {
        try { return mp.validateInventoryAdmission(id, next) === true; }
        catch (error) { throw SETTLEMENT.refusal(String(error.message || error)); }
      };
      transfer.casBowReservation = function(id, expected, receipt, next, sequence, human, debit) {
        var token=QUEST_TRANSFER.actorIdentity(mp,id);
        if(!token)return false;
        var owner=JSON.parse(token);
        if(owner.desc!==human.desc || owner.profileId!==human.profileId)return false;
        return mp.compareAndSetInventoryAndProperty(id,expected,receipt,next,sequence,human.profileId,
          {name:'thornswoodBowReservation',expected:debit?null:sequence-1,replacement:debit?sequence:null,
            expectedLifeGeneration:owner.life,expectedRuntimeIdentity:owner.runtime});
      };
    }
    transfer.casSale=function(id,expected,receipt,next,sequence,human,terms) {
      var token=QUEST_TRANSFER.actorIdentity(mp,id);
      if(!token)return false;
      var owner=JSON.parse(token);
      if(owner.desc!==human.desc || owner.profileId!==human.profileId)return false;
      var property='thornswoodCommittedActivity';
      var before=mp.get(id,property);
      var record=before && typeof before==='object' && !Array.isArray(before)?Object.assign({},before):{};
      function increase(key,amount) {
        var old=record[key];
        if(!Number.isSafeInteger(old) || old<0)old=0;
        record[key]=old+Math.min(amount,Number.MAX_SAFE_INTEGER-old);
      }
      increase('sold',terms.units);
      increase('saleGold',terms.gold);
      if(QUEST_TRANSFER.actorIdentity(mp,id)!==token)return false;
      return mp.compareAndSetInventoryAndProperty(id,expected,receipt,next,sequence,human.profileId,
        {name:property,expected:before==null?null:before,replacement:record,
          expectedLifeGeneration:owner.life,expectedRuntimeIdentity:owner.runtime});
    };
  }
  return transfer;
}

// A proposed ledger value only; the caller commits stock and clock together.
function agedMerchantStock(state, spoilage, merchantId, now) {
  if (!spoilage || typeof spoilage.storageTime !== 'function' || typeof spoilage.aged !== 'function')
    throw SETTLEMENT.refusal('Merchant food aging is unavailable. Nothing moved.');
  if (!Number.isSafeInteger(now) || now <= 0) throw SETTLEMENT.refusal('The shop clock cannot be verified. Nothing moved.');
  var next = JSON.parse(JSON.stringify(state)), clock = state.spoilClock;
  // A shop's clock starts the first time it opens, which is before anything
  // can go on its shelf: every trade, supply and turn-in opens the shop first.
  // A shelf with goods and no clock was not written by this code.
  if (clock === undefined) {
    if (Array.isArray(state.stock) && state.stock.length)
      throw SETTLEMENT.refusal('The shop food clock cannot be verified. Nothing moved.');
    clock = {at:now,days:0};
  }
  if (!clock || typeof clock !== 'object' || Array.isArray(clock) || Object.keys(clock).length !== 2 ||
      !Number.isSafeInteger(clock.at) || clock.at <= 0 || clock.at > now ||
      !Number.isSafeInteger(clock.days) || clock.days < 0 || clock.days > Math.floor((now-clock.at)/spoilage.DAY_MS))
    throw SETTLEMENT.refusal('The shop food clock cannot be verified. Nothing moved.');
  var time = spoilage.storageTime(merchantId,clock.at,clock.days,now);
  next.stock.forEach(function (row) {
    if (Object.prototype.hasOwnProperty.call(row,'ageUnknown'))
      throw SETTLEMENT.refusal('The shop food age cannot be verified. Nothing moved.');
    var entry = row.entry || {baseId:row.baseId,count:row.count};
    SETTLEMENT.inventory({entries:[entry]});
    if (entry.baseId !== row.baseId || entry.count !== row.count)
      throw SETTLEMENT.refusal('The shop food count cannot be verified. Nothing moved.');
    var changed = spoilage.aged([entry],time.turned).entries[0];
    if (!changed || changed.count !== row.count) throw SETTLEMENT.refusal('The shop food count cannot be verified. Nothing moved.');
    if (JSON.stringify(changed) !== JSON.stringify(entry)) {
      row.entry = changed;
      if (changed.baseId !== row.baseId) { row.baseId = changed.baseId; row.name = changed.name; }
    }
  });
  next.spoilClock = time.clock;
  return JSON.stringify(next) === JSON.stringify(state) ? null : next;
}

function createMerchantTrading(deps) {
  var purses = deps.purses;
  var prices = deps.prices;
  var transfer = deps.transfer;
  var world = deps.world;
  // An entry the server made into something else on a plain record (a hair
  // dye on the Bowl, #2675) is neither counted nor taken as the plain item.
  var minted = typeof deps.minted === 'function' ? deps.minted : function () { return false; };
  // A piece that is not the plain piece the book prices (a condition, a
  // tier, an enchantment, one being worn) is not the trader's to take or
  // hand out (#4721, plainPiece in the settlement).
  // Food's days left on its name are the spoilage block's, and travel with
  // the food (#8118): its own ownName says which names it wrote.
  function freshName(entry) {
    var spoil = typeof deps.spoilage === 'function' ? deps.spoilage() : null;
    return !!(spoil && typeof spoil.ownName === 'function' && spoil.ownName(entry));
  }
  function plainPiece(entry) { return SETTLEMENT.plainPiece(entry, freshName); }
  function offShelf(entry) { return minted(entry) || !plainPiece(entry); }
  var places = deps.places || {};
  var permits = createRolePermissions(places,deps.roleTables);
  var now = deps.now || function () { return Date.now(); };
  var reach = deps.reach == null ? REACH : deps.reach;
  var sessions = new Map();
  function ageStock(merchantId,state,caller) {
    if (!state || state.pending || typeof deps.spoilage !== 'function') return state;
    var next = agedMerchantStock(state,deps.spoilage(),merchantId,now());
    if (!next) return state;
    var committed = purses.compareAndCommit(merchantId,state.revision || 0,next,caller);
    if (!committed) throw SETTLEMENT.refusal('The trader changed. Choose the trade again. Nothing moved.');
    return committed;
  }
  var viewOwners = new WeakMap();
  var sessionSerial = 0;
  /*
    Trades armed and not yet finished, by their settlement's pending id
    (#5419): what to count for the hold and what to tell the person once the
    save storage has acknowledged the transfer, which is always a later tick.
    Bounded like the settlement's own outcomes.
  */
  var awaiting = new Map(), MAX_AWAITING = 4 * SETTLEMENT.MAX_PENDING;
  function tradeSaid(row, gold, purse) {
    return (row.verb === 'buy' ? 'Bought ' : 'Sold ') + row.count + ' ' + row.name + ' for ' + gold + '. ' + (row.tax ? 'The hold takes ' + row.tax + ' of it as tax. ' : '') + 'Purse ' + purse + '.' +
      (row.kept ? ' Only plain pieces were taken; your ' + row.kept + ' stayed with you.' : '');
  }
  function countTrade(row) {
    // The pieces that changed hands, for staff's hold economy page (#3164).
    if (typeof deps.traded !== 'function') return;
    try { deps.traded(row); }
    catch (error) { if (typeof deps.log === 'function') deps.log('hold economy count failed: ' + error); }
  }
  // One finished trade or paid commission, for the sales record staff read on the trader's window.
  function sold(sale) {
    if (typeof deps.sold !== 'function') return;
    try { deps.sold(sale); }
    catch (error) { if (typeof deps.log === 'function') deps.log('trader sales record failed: ' + error); }
  }
  function await_(pendingId, entry) {
    awaiting.delete(pendingId);
    awaiting.set(pendingId, entry);
    while (awaiting.size > MAX_AWAITING) awaiting.delete(awaiting.keys().next().value);
  }
  // Each awaited transfer the settlement finished: counted, and its words left on its session's panel.
  function settleAwaited() {
    Array.from(awaiting.entries()).forEach(function (entry) {
      var how = typeof settlement.outcome === 'function' ? settlement.outcome(entry[0]) : null;
      if (!how) return;
      awaiting.delete(entry[0]);
      var done = entry[1], state = purses.read(done.merchantId);
      if (how === 'done' && done.counted) countTrade(done.counted);
      if (how === 'done' && done.sale) sold(done.sale);
      var note = how === 'done' ? done.said(state) : done.released;
      if (sessions.get(done.profileId) === done.session) { done.session.note = note; done.session.view = null; }
    });
  }
  var settlement = SETTLEMENT.createSettlement({purses:purses,transfer:transfer,world:deps.namespace || purses.namespace,log:deps.log,now:now,stableForm:deps.stableForm,tax:deps.tax});
  // What this hold takes of a sale to its traders, in percent.
  function taxRate(place) { return deps.tax ? deps.tax.rate(place.bookHold) : 0; }
  var active = deps.suspended !== true, closed = false;
  var commissions=COMMISSIONS.createCommissions({rows:deps.commissions||[],purses:purses,transfer:transfer,rewards:deps.rewards,
    eligible:deps.commissionEligible,settlement:settlement,addStock:addStock,offShelf:offShelf,baseDish:deps.baseDish,now:now,
    off:function(id){var quests=typeof deps.quests==='function'&&deps.quests();return !!(quests&&quests.isOff&&quests.isOff(id));},
    leaveSeconds:function(){var quests=typeof deps.quests==='function'&&deps.quests();return quests&&quests.leaveSeconds?quests.leaveSeconds():0;}});

  /*
    What a piece that is not the plain one is, in words, for the line that
    says it stays in the pack (#4721). Its name already carries a condition,
    a tier or a mark; the rest is said after it.
  */
  function pieceWords(entry, plainName) {
    var said = typeof entry.name === 'string' && entry.name ? entry.name : plainName;
    var extra = [];
    if (entry.enchantmentId != null || entry.madeEnchantment != null || entry.chargePercent != null || entry.maxCharge != null) extra.push('enchanted');
    if (entry.health != null) extra.push('tempered');
    if (entry.soul != null) extra.push('holding a soul');
    if (entry.poisonId != null) extra.push('poisoned');
    if (entry.worn === true || entry.wornLeft === true) extra.push('worn on you');
    if (!extra.length && said === plainName) extra.push('not the plain piece');
    return said + (extra.length ? ' (' + extra.join(', ') + ')' : '');
  }
  // The pieces of one record in a pack that a trader leaves alone, said as a list.
  function keptPieces(entries, baseId, plainName) {
    var counted = [], at = Object.create(null);
    entries.forEach(function (entry) {
      if (entry.baseId !== baseId || minted(entry) || plainPiece(entry)) return;
      var words = pieceWords(entry, plainName);
      if (!(words in at)) { at[words] = counted.length; counted.push({words:words,count:0}); }
      counted[at[words]].count += entry.count;
    });
    return counted.map(function (row) { return (row.count > 1 ? row.count + ' x ' : '') + row.words; });
  }
  function listed(words) {
    var shown = words.slice(0, 6);
    if (words.length > shown.length) shown.push(words.length - shown.length + ' more');
    return shown.length < 2 ? shown.join('') : shown.slice(0, -1).join(', ') + ' and ' + shown[shown.length - 1];
  }

  // The fewest days food has left, off the name the spoilage block wrote on it. undefined when it says none.
  function soonest(days, entry) {
    var said = entry && /\((\d{1,3}) days? left\)$/.exec(String(entry.name || ''));
    return !said ? days : days === undefined ? Number(said[1]) : Math.min(days, Number(said[1]));
  }

  function placeOf(reference) {
    return places[reference] || null;
  }
  // Somebody who gives work and trades nothing (#9578, game/data/quest-givers.json):
  // no purse, no shelf and no price list, only the quests that name them.
  function giverOf(merchantId) {
    return typeof deps.giver === 'function' && deps.giver(merchantId) || null;
  }
  // What stands behind a panel: the trader's purse and shelf as the ledger
  // has them, or the giver, who has neither.
  function stateOf(merchantId, how, caller) {
    var giver = giverOf(merchantId);
    return giver ? {reference:giver.reference,giver:giver} : ageStock(merchantId,purses[how](merchantId),caller);
  }
  function standsAt(state) {
    return state.giver ? {name:state.giver.name,locationName:state.giver.place,hold:state.giver.hold,bookHold:null} : placeOf(state.reference);
  }

  function fail(text, view) {
    return { text: text, view: view || null };
  }

  // The hold's book prices a dish once. Each shelf entry keeps its own form.
  function marketBase(baseId) {
    return typeof deps.baseDish === 'function' ? deps.baseDish(baseId) || baseId : baseId;
  }

  function stockCopy(stock) { return JSON.parse(JSON.stringify(stock || [])); }
  function addStock(stock, entries, name) {
    entries.forEach(function (entry) {
      var key = SETTLEMENT.metadataKey(entry);
      var row = stock.find(function (held) {
        return held.name === name && SETTLEMENT.metadataKey(held.entry || {baseId:held.baseId,count:held.count}) === key;
      });
      if (row) {
        if (row.count + entry.count > MAX_GOLD) throw SETTLEMENT.refusal('The shelf is full.');
        row.count += entry.count; row.entry = Object.assign({}, entry, {count:row.count});
      } else stock.push({baseId:entry.baseId,count:entry.count,name:name,entry:JSON.parse(JSON.stringify(entry))});
    });
    SETTLEMENT.inventory({entries:stock.map(function (row) { return row.entry || {baseId:row.baseId,count:row.count}; })});
    return stock;
  }
  function takeStock(stock, baseId, name, count) {
    var entries = [], left = count;
    for (var i = 0; i < stock.length && left > 0; i++) {
      var row = stock[i];
      if (marketBase(row.baseId) !== baseId || String(row.name || '').toLowerCase() !== name.toLowerCase()) continue;
      if (!plainPiece(row.entry || {baseId:row.baseId,count:row.count})) continue;
      var n = Math.min(row.count, left);
      entries.push(Object.assign({}, row.entry || {baseId:row.baseId}, {count:n}));
      row.count -= n; left -= n;
      if (row.entry) row.entry.count = row.count;
    }
    if (left) throw SETTLEMENT.refusal('The shelf is empty.');
    return {stock:stock.filter(function (row) { return row.count > 0; }),entries:entries};
  }

  function inReach(humanId, merchantId) {
    var human = world.actor(humanId);
    var merchant = world.actor(merchantId);
    if (!human || !merchant) {
      return { ok: false, reason: 'You are not close enough to trade.' };
    }
    if (human.isHuman !== true || !(human.profileId > 0)) {
      return { ok: false, reason: 'Only a person can trade.' };
    }
    if (merchant.isHuman || merchant.profileId > 0) {
      return { ok: false, reason: 'That is not a guild trader.' };
    }
    if (merchant.isDead !== false || merchant.isDisabled !== false) {
      return { ok: false, reason: 'This guild trader is unavailable.' };
    }
    if (!human.pos || !merchant.pos || String(human.cell) !== String(merchant.cell) || human.cell == null || human.cell === '') {
      return { ok: false, reason: 'You are not close enough to trade.' };
    }
    var d = Math.hypot(
      human.pos[0] - merchant.pos[0],
      human.pos[1] - merchant.pos[1],
      human.pos[2] - merchant.pos[2]
    );
    if (!(d <= reach)) return { ok: false, reason: 'You are not close enough to trade.' };
    return { ok: true, distance: d, human: human };
  }

  function authed(profileId, human) {
    return Number(profileId) > 0 && Number(profileId) === Number(human.profileId);
  }

  function sessionIdentity(human) {
    if (!human || !human.isHuman || !Number.isSafeInteger(human.profileId) || human.profileId<=0 ||
        typeof human.desc!=='string' || !human.desc || !Number.isSafeInteger(human.lifeGeneration) || human.lifeGeneration<0 ||
        typeof human.runtimeIdentity!=='string' || !/^[1-9][0-9]{0,19}$/.test(human.runtimeIdentity) ||
        human.runtimeIdentity.length===20 && human.runtimeIdentity>'18446744073709551615') return null;
    return JSON.stringify([human.desc,human.profileId,human.lifeGeneration,human.runtimeIdentity]);
  }

  function rumourFor(reference) {
    var rumours=typeof deps.rumours==='function' && deps.rumours();
    try { return rumours && typeof rumours.rumour==='function' ? String(rumours.rumour(reference) || '') : ''; } catch (error) { return ''; }
  }

  function questView(actorId,merchantId) {
    var quests=typeof deps.quests==='function' && deps.quests();
    return (quests ? quests.describe(actorId,merchantId) : []).concat(commissions.view(actorId,merchantId));
  }

  // A supply wait is keyed by the character's runtime form id (#2870), the
  // one shape every register keeps, never by its formDesc. A human whose
  // formDesc is not a runtime form has no key and cannot supply.
  function supplyKey(human, itemName) {
    var id = COMMISSION_STATE.formIdOf(human && human.desc);
    return id ? JSON.stringify([id, human.profileId, itemName.toLowerCase()]) : '';
  }
  function lastSupply(state, key) {
    return (state.supply || {})[key] || 0;
  }

  function sessionCurrent(actorId, profileId, session) {
    return active && sessions.get(profileId)===session && !!session && session.actorId===actorId;
  }

  function ownsSession(actorId, profileId, session) {
    var identity = sessionIdentity(world.actor(actorId));
    return sessionCurrent(actorId,profileId,session) && identity === session.identity;
  }

  function closedView(actorId, profileId, session) {
    if (!session) return null;
    if (sessions.get(profileId)===session) sessions.delete(profileId);
    var view={open:false};
    viewOwners.set(view,{actorId:actorId,profileId:profileId,session:undefined,identity:session.identity});
    return view;
  }

  function matchesViewOwner(actorId, view) {
    var owner=view && viewOwners.get(view);
    return active && (!owner || owner.actorId===actorId && sessions.get(owner.profileId)===owner.session);
  }

  function isCurrentView(actorId, view) {
    var owner = view && viewOwners.get(view);
    // Legacy callers can publish their own notices. Controller-produced views
    // retain their owner until the actual property write, including closures.
    if (!owner) return active;
    if (owner.actorId !== actorId) return false;
    if (view.open === false) {
      var identity=sessionIdentity(world.actor(actorId));
      return matchesViewOwner(actorId,view) && identity===owner.identity;
    }
    return ownsSession(actorId, owner.profileId, owner.session);
  }

  function viewFor(merchantId, state, place, actorId, profileId, note, owner) {
    var viewSession = owner ? owner.session : sessions.get(profileId);
    var viewIdentity = owner ? owner.identity : (viewSession && viewSession.identity);
    var giver = state.giver;
    var catalog = !giver && prices.catalog ? prices.catalog(place.bookHold, state.reference) : [];
    var offers = [], supplyIds = [], availablePurse=giver ? 0 : COMMISSION_STATE.spendable(state);
    var counts = Object.create(null), packDays = Object.create(null), packReady = true, pack = [], kept = [], keptSeen = Object.create(null);
    if (settlement.available()) {
      try {
        pack = SETTLEMENT.inventory(transfer.inventory(actorId)).entries;
        pack.forEach(function (entry) {
          if (offShelf(entry)) return;
          var baseId = marketBase(entry.baseId);
          counts[baseId] = (counts[baseId] || 0) + entry.count;
          packDays[baseId] = soonest(packDays[baseId], entry);
        });
      } catch (error) { packReady = false; pack = []; }
    }
    var canTrade = !giver && packReady && !state.pending && settlement.canInventoryMutation(actorId);
    var quotedBuy = false, carriedBuy = false, seen = Object.create(null);
    for (var i = 0; i < catalog.length; i++) {
      var row = catalog[i];
      var resolved = deps.resolve ? deps.resolve(row.name) : null;
      if (!resolved || resolved.error || !resolved.baseId || resolved.baseId === GOLD_BASE) continue;
      var accepts = permits(state.reference,'buy',resolved.baseId);
      var sells = permits(state.reference,'sell',resolved.baseId);
      if (!accepts && !sells) continue;
      var name = row.name, key = String(resolved.name || name).toLowerCase();
      var priceKey = String(name).toLowerCase();
      if (seen[priceKey]) continue;
      seen[priceKey] = true;
      // Price books key their submitted labels. The resolved canonical name
      // identifies inventory and shelf goods, not a different price row.
      var price = prices.quote(place.bookHold, name, state.reference) || {buy:null,sell:null};
      var buy = accepts && Number.isInteger(price.buy) && price.buy >= 0 && price.buy <= MAX_GOLD ? price.buy : null;
      var sell = sells && Number.isInteger(price.sell) && price.sell >= 0 && price.sell <= MAX_GOLD ? price.sell : null;
      var carried = counts[resolved.baseId] || 0;
      if (buy !== null && !keptSeen[resolved.baseId]) {
        keptSeen[resolved.baseId] = true;
        kept = kept.concat(keptPieces(pack, resolved.baseId, resolved.name || name));
      }
      if (buy !== null) quotedBuy = true;
      if (buy !== null && carried > 0) carriedBuy = true;
      var count = 0, shelfDays;
      var stock = state.stock || [];
      for (var s = 0; s < stock.length; s++) {
        if (marketBase(stock[s].baseId) === resolved.baseId && String(stock[s].name || '').toLowerCase() === key &&
            plainPiece(stock[s].entry || {baseId:stock[s].baseId,count:stock[s].count})) {
          count += stock[s].count;
          shelfDays = soonest(shelfDays, stock[s].entry);
        }
      }
      offers.push(Object.assign({
        name: name,
        canonicalName: resolved.name || name,
        buy: buy,
        sell: sell,
        carried: carried,
        maxSell: canTrade && buy !== null ? Math.min(carried, MAX_COUNT, buy === 0 ? MAX_COUNT : Math.floor(availablePurse / buy)) : 0,
        stock: count
      }, packDays[resolved.baseId] === undefined ? {} : {packDays: packDays[resolved.baseId]},
        shelfDays === undefined ? {} : {shelfDays: shelfDays},
        prices.from ? {from: prices.from(place.bookHold, name, state.reference)} : {}));
      supplyIds.push(resolved.baseId);
    }
    var supply = [];
    var human = settlement.available() ? transfer.identity(actorId) : null;
    var owns = human && COMMISSION_STATE.formIdOf(human.desc) && human.profileId === profileId;
    var at = now();
    for (var k = 0; k < offers.length; k++) {
      if (offers[k].buy == null || !permits(state.reference,'supply',supplyIds[k])) continue;
      var pay = offers[k].buy * SUPPLY_COUNT;
      var last = owns ? lastSupply(state, supplyKey(human, offers[k].canonicalName)) : 0;
      var ready = !!owns && canTrade && availablePurse >= pay && (!last || at - last >= SUPPLY_WAIT);
      supply.push({ name: offers[k].name, pay: pay, unit: offers[k].buy, count: SUPPLY_COUNT, carried: offers[k].carried, ready: ready, waitUntil: last && last + SUPPLY_WAIT > at ? last + SUPPLY_WAIT : 0 });
    }
    var view = {
      open: true,
      // Only work here: the panel has no trade page and no purse.
      workOnly: !!giver,
      transfer: settlement.available(),
      canTrade: canTrade,
      trader: place.name || 'Trader',
      place: place.locationName || '',
      hold: place.bookHold,
      purse: giver ? null : state.purse,
      reservedPurse:giver ? 0 : state.purse-availablePurse,
      gold: packReady && settlement.available() ? (counts[GOLD_BASE] || 0) : null,
      at: at,
      offers: offers,
      sellReason: offers.some(function (offer) { return offer.maxSell > 0; }) ? '' :
        !settlement.available() ? 'Trading is unavailable. Nothing has moved.' :
        !packReady ? 'Your pack could not be read. Nothing has moved.' :
        state.pending ? 'This trader is finishing another trade.' :
        !canTrade ? 'Your inventory is waiting for its saved trade.' :
        !quotedBuy ? 'This trader has no submitted buy prices.' :
        !carriedBuy ? (kept.length ? 'You carry no plain piece this trader buys.' : 'You are not carrying anything this trader buys.') :
        'This trader cannot afford the goods you are carrying.',
      // What the pack holds of the goods this trader buys that is not the
      // plain piece, so the panel says which pieces a sale leaves (#4721).
      kept: kept,
      supply: supply,
      tax: giver ? 0 : taxRate(place),
      quests: questView(actorId,merchantId),
      // What talk in the shop is of today (#8113, dungeon-rumours.ts).
      rumour: rumourFor(state.reference),
      note: note || (settlement.available() ? '' : 'Buying and selling wait on the native transfer. Nothing has moved.')
    };
    // The last sales here, for whoever may read the trade log: undefined for everybody else.
    var sales = typeof deps.sales === 'function' && !giver ? deps.sales(profileId, merchantId) : undefined;
    if (sales) view.sales = sales;
    var currentIdentity = viewIdentity ? sessionIdentity(world.actor(actorId)) : null;
    if (!active || sessions.get(profileId) !== viewSession || viewIdentity && currentIdentity !== viewIdentity) return null;
    if (viewSession && viewSession.actorId===actorId) view.sessionId=viewSession.id;
    viewOwners.set(view,{actorId:actorId,profileId:profileId,session:viewSession});
    return view;
  }

  function viewKey(view) {
    var copy = Object.assign({}, view);
    delete copy.at;
    delete copy.note;
    // The day's rumour turning over is not a change to the trade.
    delete copy.rumour;
    return JSON.stringify(copy);
  }

  // What the person reads when a step fails (#4781): a refusal's own
  // What a trader's Guild work page held for one person, on one line, the
  // first time they open that trader (#9551). A tester said no trader gave
  // them work, and nothing in the log said what any trader offered, so the
  // page could not be told apart from a trader with none. Each piece of work
  // is counted by its state; work the person cannot take is named with why.
  function workLine(merchantId, actorId, quests) {
    var counts = {}, held = [];
    (quests || []).forEach(function (quest) {
      var state = String(quest && quest.state || 'unknown');
      counts[state] = (counts[state] || 0) + 1;
      if (state === 'locked' || state === 'unavailable') {
        held.push(String(quest.id) + ' ' + state + (state === 'locked' ? ' (needs ' + String(quest.who || '?') + ')' :
          quest.kind === 'commission' && quest.check ? ' (' + String(quest.check).slice(-80) + ')' : ''));
      }
    });
    var tally = Object.keys(counts).sort().map(function (k) { return counts[k] + ' ' + k; }).join(', ');
    return 'merchant work at ' + (merchantId >>> 0).toString(16) + ' for ' + (actorId >>> 0).toString(16) + ': ' +
      ((quests || []).length ? tally : 'none') + (held.length ? '; ' + held.slice(0, 8).join('; ') +
      (held.length > 8 ? '; and ' + (held.length - 8) + ' more' : '') : '');
  }

  // sentence, or the plain one given here, with the server's own error and
  // where it was thrown in the log, on one line.
  function said(error, plain, where) {
    if (error && error.refusal === true) return String(error.message);
    if (typeof deps.log === 'function')
      deps.log('merchant ' + where + ': ' + String(error && error.stack || error).replace(/\s*\n\s*/g, ' | '));
    return plain;
  }

  // Ends one session with a sentence its person hears. A closed panel shows
  // no note, so the sentence also goes to them as a notice.
  function closeWith(profileId, session, note, views) {
    var closed = closedView(session.actorId,profileId,session);
    closed.note = note;
    views.push({actorId:session.actorId,view:closed});
    if (typeof deps.notice === 'function' && isCurrentView(session.actorId,closed)) {
      try { deps.notice(profileId,note); }
      catch(noticeError) { if (typeof deps.log === 'function') deps.log('Merchant notice failed: '+noticeError); }
    }
  }

  var UNSHOWN = 'This trader cannot be shown right now. Nothing moved.';
  var STOPPED = 'Trading has stopped until the server restarts. A trade already under way is kept.';

  /*
    The once-a-second refresh (#4781). Each open session is its own step: a
    session whose refresh throws is closed, and its error logged, that once,
    while every other session is still refreshed and still closed when its
    person walks away. Before, the walk was one unguarded loop, so the first
    session that threw ended the walk for every session after it, every
    second, and stayed open to do it again.
    A failure in the step every session shares (the settlement's tick, the
    finished trades) means the ledger cannot be trusted, so the settlement
    fails closed; and once it has, nothing can trade again in this run, so
    every open panel is closed with a notice instead of being left showing
    offers nobody can take.
  */
  function recover() {
    if (!active) return [];
    var views = [];
    try {
      settlement.tick();
      settleAwaited();
    } catch (error) {
      said(error, '', 'settlement failed closed');
      settlement.shutdown();
    }
    if (settlement.stopped()) {
      closed = true;
      Array.from(sessions.entries()).forEach(function (entry) {
        if (sessions.get(entry[0]) === entry[1]) closeWith(entry[0],entry[1],STOPPED,views);
      });
      return shown(views);
    }
    Array.from(sessions.entries()).forEach(function (entry) {
      var profileId=entry[0],session=entry[1];
      try { refresh(profileId,session,views); }
      catch (error) {
        var note = said(error, UNSHOWN, 'session at trader ' + (Number(session.merchantId) >>> 0).toString(16) + ' closed');
        if (active && sessions.get(profileId)===session) closeWith(profileId,session,note,views);
      }
    });
    return shown(views);
  }

  function shown(views) {
    return views.filter(function(result){return isCurrentView(result.actorId,result.view);})
      .filter(function(result){return matchesViewOwner(result.actorId,result.view);});
  }

  function refresh(profileId, session, views) {
    if (!active || sessions.get(profileId)!==session) return;
    var reached=inReach(session.actorId,session.merchantId);
    if (!active || sessions.get(profileId)!==session) return;
    if (!reached.ok || !authed(profileId,reached.human) || sessionIdentity(reached.human)!==session.identity) {
      sessions.delete(profileId);
      var closed=closedView(session.actorId,profileId,session);
      views.push({actorId:session.actorId,view:closed}); return;
    }
    var state;
    try {
      state = stateOf(session.merchantId,'read',function(){return ownsSession(session.actorId,profileId,session);});
    } catch(error) {
      var note = said(error, UNSHOWN, 'stock at trader ' + (Number(session.merchantId) >>> 0).toString(16));
      if (!active || sessions.get(profileId)!==session) return;
      closeWith(profileId,session,note,views);
      return;
    }
    var place = state && standsAt(state);
    // A trader the ledger or the places no longer hold cannot be shown, so its
    // session ends the way opening it would refuse.
    if (!state) { closeWith(profileId,session,'That is not a guild trader.',views); return; }
    if (!place || !place.bookHold && !state.giver) { closeWith(profileId,session,'This trader has no hold price list.',views); return; }
    var view=viewFor(session.merchantId,state,place,session.actorId,profileId,session.note,{session:session,identity:session.identity});
    var current = sessionIdentity(world.actor(session.actorId));
    if (!active || sessions.get(profileId) !== session) return;
    if (current !== session.identity) {
      sessions.delete(profileId);
      var closed=closedView(session.actorId,profileId,session);
      views.push({actorId:session.actorId,view:closed}); return;
    }
    if (!view) return;
    if (session.view === viewKey(view)) return;
    views.push({actorId:session.actorId,view:view});
  }

  function sessionMerchant(profileId) {
    var session = sessions.get(Number(profileId));
    return session ? session.merchantId : 0;
  }

  function command(ctx) {
    if (!active) return fail('Trading is unavailable.');
    var parts = (ctx && ctx.parts) || [];
    var profileId = Number(ctx && ctx.profileId) || 0;
    var actorId = ctx && ctx.actorId;
    var verb = String(parts[1] || '').toLowerCase();
    if (!profileId || !actorId) return fail('You are not in the world yet.');
    var requestSession = sessions.get(profileId);
    if (verb === 'join' || verb === 'dues' || verb === 'fee') {
      return fail('People cannot join the Merchant\'s Guild.');
    }
    if (verb === 'scene') {
      return fail('Scene quests are not paid from a trader\'s purse.');
    }
    if (verb === 'e') {
      var pressed = parseInt(String(parts[2] || ''), 16);
      if (!pressed || (typeof deps.isTrader === 'function' && !deps.isTrader(pressed) && !giverOf(pressed))) {
        return { text: '', view: null };
      }
      if (!active || sessions.get(profileId)!==requestSession) return {text:'',view:null};
      return command({ actorId: actorId, profileId: profileId, parts: ['/merchant', pressed.toString(16)] });
    }
    if (verb === 'close') {
      sessions.delete(profileId);
      return { text: 'You step back from the trader.', view: closedView(actorId,profileId,requestSession) };
    }
    if (verb === 'refresh') {
      var openId = sessionMerchant(profileId);
      if (!openId) return fail('You are not at a trader.');
      return command({ actorId: actorId, profileId: profileId, parts: ['/merchant', openId.toString(16)] });
    }

    var merchantId = 0;
    if (!verb || verb === 'open' || /^[0-9a-f]+$/i.test(verb)) {
      var token = verb === 'open' ? parts[2] : (verb || '');
      if (!token) return fail('Press E on a guild trader.');
      merchantId = parseInt(token, 16);
      if (!merchantId) return fail('That is not a guild trader.');
      var prior = requestSession;
      var reached = inReach(actorId, merchantId);
      if (!active || sessions.get(profileId)!==prior) return fail('This character is unavailable.');
      if (!reached.ok) return fail(reached.reason, closedView(actorId,profileId,prior));
      if (!authed(profileId, reached.human)) return fail('That request is not yours.');
      var identity=sessionIdentity(reached.human);
      if (!identity) return fail('This character is unavailable.', closedView(actorId,profileId,prior));
      var state;
      try { state = stateOf(merchantId,'prepare',function(){return active && sessions.get(profileId)===prior;}); }
      catch(error) { return fail(said(error, UNSHOWN, 'opening trader ' + (merchantId >>> 0).toString(16))); }
      if (!active || sessions.get(profileId)!==prior) return fail('This character is unavailable.');
      if (!state) return fail('That is not a guild trader.');
      var place = standsAt(state);
      if (!place || !place.bookHold && !state.giver) {
        return fail('This trader has no hold price list.', closedView(actorId,profileId,prior));
      }
      var repeat = prior && prior.merchantId === merchantId && (now() - prior.at) < 3000;
      var opened = viewFor(merchantId, state, place, actorId, profileId,undefined,{session:prior,identity:identity});
      if (!opened) return {text:'',view:null};
      opened.sessionId=identity+':'+now()+':'+(++sessionSerial);
      var nextSession={ id:opened.sessionId, merchantId: merchantId, actorId:actorId, identity:identity, quests:JSON.stringify(opened.quests), view:viewKey(opened), at: now() };
      var current = sessionIdentity(world.actor(actorId));
      if (!active || sessions.get(profileId) !== prior || current !== identity) return {text:'',view:null};
      if (!repeat && typeof deps.log === 'function') deps.log(workLine(merchantId, actorId, opened.quests));
      sessions.set(profileId,nextSession);
      viewOwners.set(opened,{actorId:actorId,profileId:profileId,session:nextSession});
      return {
        text: repeat || state.giver ? '' : (opened.transfer
          ? ('Trading with ' + opened.trader + ' in ' + opened.place + '. Purse ' + opened.purse + '.')
          : ('The list for ' + opened.trader + ' is open. ' + opened.note)),
        view: opened
      };
    }

    merchantId = sessionMerchant(profileId);
    if (!merchantId) return fail('Press E on a guild trader.');
    if (sessions.get(profileId).actorId !== actorId) {
      sessions.delete(profileId);
      return fail('Press E on a guild trader with this character.', closedView(actorId,profileId,requestSession));
    }
    var originalSession = sessions.get(profileId), quests, heldQuest;
    function refuseSession(text) {
      if (sessions.get(profileId)!==originalSession) return fail(text);
      sessions.delete(profileId);
      return fail(text, closedView(actorId,profileId,originalSession));
    }
    if (verb === 'quest' && !commissions.has(String(parts[3]),actorId,merchantId)) {
      quests = typeof deps.quests==='function' && deps.quests();
      if (!quests || typeof quests.capture!=='function') return fail('Quest work is unavailable.');
      heldQuest = quests.capture(actorId);
      if (!heldQuest) return fail('Quest work is unavailable.');
    }
    var again = inReach(actorId, merchantId);
    if (!again.ok) {
      return refuseSession(again.reason);
    }
    if (!authed(profileId, again.human)) return fail('That request is not yours.');
    var reachedIdentity=sessionIdentity(again.human);
    var currentIdentity=sessionIdentity(world.actor(actorId));
    if (!active || sessions.get(profileId)!==originalSession ||
        reachedIdentity!==originalSession.identity || currentIdentity!==originalSession.identity) {
      return refuseSession('Press E on a guild trader with this character.');
    }
    if (verb === 'quest') {
      if (parts.length<4 || parts.length>5) return fail('Choose the work in the trader panel.');
      var isCommission=commissions.has(String(parts[3]),actorId,merchantId);
      var result=isCommission?commissions.act(actorId,merchantId,String(parts[2]),String(parts[3]),parts[4],{
        current:function(){return ownsSession(actorId,profileId,originalSession);},
        alive:function(){return sessionCurrent(actorId,profileId,originalSession);}}):
        quests.act(actorId,String(parts[2]),String(parts[3]),parts[4],merchantId,heldQuest,
          function(){return sessionCurrent(actorId,profileId,originalSession);});
      var reasons={class:'This work takes a different class.',rank:'This work takes a higher rank.',
        eligibility:'You do not meet this work\'s class or profession requirements.',
        cooldown:'This work is still resting.',open:'You already hold this work.',gem:'Choose a gem first.',
        short:'You have not drawn enough to turn this work in.',
        'short-goods':'You do not carry everything this work asks for.',
        'goods-short':'Bring two practice portions to turn in this order.',
        'lesson-progress':'Finish the lesson, then return to your instructor.',
        'lesson-complete':'You have already completed this lesson.',none:'You do not hold this work.',
        'delve-progress':'Open the end chest this work names, then return.',
        'delve-before':'Finish the work this one follows first.',
        'delve-kills':'Defeat as many as this work names in its place, then return.',
        'claw-had':'This character already carries the Golden Claw.',
        unbound:'This work has no appointed place yet.',unwritten:'The work could not be committed just now.',
        unavailable:'Quest work is unavailable.',role:'This trader does not handle that work.',retired:'That work is no longer offered.',
        allowance:'Your new scene work has reached its shared daily gold allowance.',
        price:'The reward price changed or is missing. Choose the work again.',
        capacity:'This trader cannot accept more work yet.',
        counter:'This trader cannot accept more work yet.',waiting:'The transfer is waiting for its saved inventory.',
        'open-limit':'Finish or leave one of your three open jobs of this kind first.',
        recovery:'This work needs its saved payment checked. You can leave it without payment, or ask staff for recovery.',
        session:'Choose the work again from the trader.'};
      var text=result.ok ? (parts[2]==='take'?'You take the work.':parts[2]==='return'?'The work is turned in.'+(result.items&&result.items.length?' You are paid '+result.gold+' gold and given: '+result.items.join(', ')+'.':''):(isCommission||result.left)?'You leave the work without payment.':'You give back what remains of the draw and leave the work.') :
        (result.why==='eligibility' && result.detail) ||
        (result.why==='cooldown' && Number.isSafeInteger(result.waitMinutes) && result.waitMinutes>0
          ? 'This work is still resting. Come back in '+result.waitMinutes+(result.waitMinutes===1?' minute.':' minutes.') : reasons[result.why]) ||
        'The work could not be changed.';
      if (isCommission && result.settling) {
        var settling=result.settling;
        await_(settling.id, {merchantId:merchantId,counted:null,profileId:profileId,session:originalSession,
          sale:{merchantId:merchantId,actorId:actorId,verb:'work',count:1,name:settling.name,gold:settling.gold},
          said:function () { return 'The work is turned in. Paid ' + settling.gold + ' gold.'; },
          released:'Your inventory changed before the turn-in. Nothing moved. Turn the work in again.'});
      }
      if (!ownsSession(actorId,profileId,originalSession)) return {text:'',view:null};
      var questState;
      try {
        questState = stateOf(merchantId,'prepare',function(){return ownsSession(actorId,profileId,originalSession);});
      } catch(error) {
        if (!ownsSession(actorId,profileId,originalSession)) return {text:'',view:null};
        if (typeof deps.log === 'function') deps.log('Merchant shelf refresh failed after quest: ' + error);
        return refuseSession(text + ' The shelf could not be refreshed. Open the trader panel again.');
      }
      var questPlace=questState && standsAt(questState);
      var questResponse=questState && questPlace ? viewFor(merchantId,questState,questPlace,actorId,profileId,text,{session:originalSession,identity:originalSession.identity}) : closedView(actorId,profileId,originalSession);
      return questResponse && isCurrentView(actorId,questResponse) ? fail(text,questResponse) : {text:'',view:null};
    }
    if (giverOf(merchantId)) return fail('They trade nothing.');
    if (verb === 'buy' || verb === 'sell' || verb === 'supply') {
      return trade(actorId, profileId, merchantId, verb, parts.slice(2), originalSession);
    }
    return fail('Use the trader panel to buy, sell, or turn in supplies.');
  }

  function parseCountAndName(bits, fixedCount) {
    if (fixedCount) return parseCountAndName([String(fixedCount)].concat(bits),0);
    if (!bits.length) return null;
    var count = Number(bits[0]);
    if (!Number.isInteger(count) || count < 1 || count > MAX_COUNT) return null;
    var quoted = /^@[0-9]+$/.test(String(bits[1] || ''));
    var unit = quoted ? Number(bits[1].slice(1)) : null;
    if (quoted && (!Number.isInteger(unit) || unit < 0 || unit > MAX_GOLD)) return null;
    return { count: count, name: bits.slice(quoted ? 2 : 1).join(' ').trim(), quoted:quoted, unit:unit };
  }

  function trade(actorId, profileId, merchantId, verb, bits, originalSession) {
    function responseView(state,note) {
      return viewFor(merchantId,state,place,actorId,profileId,note,{session:originalSession,identity:originalSession.identity});
    }
    function response(text,state,note) {
      var view=responseView(state,note);
      return view && isCurrentView(actorId,view) ? fail(text,view) : {text:'',view:null};
    }
    var state;
    try { state = ageStock(merchantId,purses.prepare(merchantId),function(){return ownsSession(actorId,profileId,originalSession);}); }
    catch(error) { return fail(said(error, 'The trade did not go through. Nothing moved.', verb + ' stock at trader ' + (merchantId >>> 0).toString(16))); }
    if (!state) return fail('That is not a guild trader.');
    if (state.pending) return fail('This trader has a transfer waiting.');
    var place = placeOf(state.reference);
    if (!place || !place.bookHold) return fail('This trader has no hold price list.');
    var asked = parseCountAndName(bits, verb === 'supply' ? SUPPLY_COUNT : 0);
    if (!asked || !asked.name) return fail('Name the count, then the item.');
    var resolved = deps.resolve ? deps.resolve(asked.name) : null;
    if (!resolved || resolved.error || !resolved.baseId || resolved.baseId === GOLD_BASE) {
      return fail((resolved && resolved.error) || 'That item is not known.');
    }
    var itemName = resolved.name || asked.name;
    var direction = verb==='buy' ? 'sell' : verb==='sell' ? 'buy' : 'supply';
    if (!permits(state.reference,direction,resolved.baseId))
      return fail('This trader does not '+(verb==='buy'?'sell':verb==='sell'?'buy':'request')+' that item.');
    var price = prices.quote(place.bookHold, asked.name, state.reference) || { buy: null, sell: null };
    var unit = verb === 'buy' ? price.sell : price.buy;
    if (unit == null) {
      return fail(verb === 'buy' ? 'No trader sells that.' : 'No trader buys that.');
    }
    if (!Number.isInteger(unit) || unit < 0 || unit > MAX_GOLD) return fail('That price cannot be verified.');
    if (asked.quoted && asked.unit !== unit) {
      var changedPrice = 'The price changed. Check the new quote before trading.';
      return response(changedPrice,state,changedPrice);
    }
    var gold = unit * asked.count;
    if (!Number.isInteger(gold) || gold < 0 || gold > MAX_GOLD) return fail('That price cannot be verified.');
    var npcBuys = verb !== 'buy';
    var completedSupplyKey = null;
    if (verb === 'supply') {
      if (!settlement.available()) return response('Buying and selling wait on the native transfer. Nothing was taken.',state);
      var human = transfer.identity(actorId);
      if (!human || !COMMISSION_STATE.formIdOf(human.desc) || human.profileId !== profileId) return fail('That request is not yours.');
      completedSupplyKey = supplyKey(human, itemName);
      var last = lastSupply(state, completedSupplyKey);
      if (last && now() - last < SUPPLY_WAIT) return fail('That supply is not due.');
    }
    if (npcBuys && COMMISSION_STATE.spendable(state) < gold) return fail('The trader cannot pay that much from its purse.');
    if (!npcBuys && gold > 0 && world.carry(actorId, GOLD_BASE) < gold) return fail('You cannot pay.');
    if (!settlement.available()) {
      return response('Buying and selling wait on the native transfer. Nothing was taken.',state);
    }
    var nextPurse = npcBuys ? state.purse - gold : state.purse + gold;
    if (nextPurse < 0 || nextPurse > MAX_GOLD) return fail('That price cannot be verified.');
    var moved, keptWords = [], tax = npcBuys ? Math.floor(gold * taxRate(place) / 100) : 0;
    try {
      if (!ownsSession(actorId,profileId,originalSession)) return fail('The offer changed. Choose the trade again.');
      // Capture every trade's authenticated native character before a save
      // can publish a projection or reenter another request.
      var tradingHuman = transfer.identity(actorId);
      if (!tradingHuman || tradingHuman.profileId !== profileId) return fail('That request is not yours.');
      if (!ownsSession(actorId,profileId,originalSession)) return {text:'',view:null};
      try {
        state = settlement.pruneSupplyHistory(merchantId, state, SUPPLY_WAIT);
      } catch (error) {
        // The settlement fails closed; the next refresh closes every open
        // panel and the controller with it (#4781).
        settlement.shutdown();
        throw error;
      }
      if (!state || !active) return fail('The offer changed. Choose the trade again.');
      var currentHuman = transfer.identity(actorId);
      if (!currentHuman || currentHuman.desc !== tradingHuman.desc || currentHuman.profileId !== tradingHuman.profileId)
        return fail('That request is not yours.');
      var expected = SETTLEMENT.inventory(transfer.inventory(actorId));
      if (npcBuys) {
        keptWords = keptPieces(expected.entries, resolved.baseId, itemName);
        var plainHeld = expected.entries.reduce(function (n, entry) {
          return marketBase(entry.baseId) === resolved.baseId && !offShelf(entry) ? n + entry.count : n;
        }, 0);
        if (plainHeld < asked.count && keptWords.length)
          throw SETTLEMENT.refusal('A trader takes only plain pieces at the book price, and you carry ' + plainHeld + ' plain ' + itemName +
            '. Your ' + listed(keptWords) + ' stayed with you. Nothing moved.');
      }
      var outgoing = SETTLEMENT.takeEntries(expected, npcBuys ? resolved.baseId : GOLD_BASE, npcBuys ? asked.count : gold,
        npcBuys ? offShelf : minted, npcBuys ? deps.baseDish : undefined);
      var stock = stockCopy(state.stock), credit;
      if (npcBuys) {
        stock = addStock(stock, outgoing.entries, itemName);
        credit = gold > tax ? [{baseId:GOLD_BASE,count:gold - tax}] : [];
      } else {
        var picked = takeStock(stock, resolved.baseId, itemName, asked.count);
        stock = picked.stock; credit = picked.entries;
      }
      var nextSupply = JSON.parse(JSON.stringify(state.supply || {}));
      if (verb === 'supply') nextSupply[completedSupplyKey] = now();
      if (!ownsSession(actorId,profileId,originalSession)) return fail('The offer changed. Choose the trade again.');
      moved = settlement.begin({merchantId:merchantId,humanId:actorId,profileId:profileId,
        caller:function(){return ownsSession(actorId,profileId,originalSession);},
        previous:state,expected:expected,debit:outgoing.inventory,credit:credit,kind:verb,
        tax:tax ? {hold:place.bookHold,gold:tax} : null,
        next:Object.assign({purse:nextPurse,stock:stock,supply:nextSupply},
          state.commissions===undefined?{}:{commissions:JSON.parse(JSON.stringify(state.commissions))})});
    } catch (error) {
      var refused = said(error, 'The trade did not go through. Nothing moved.', verb + ' at trader ' + (merchantId >>> 0).toString(16));
      return fail(settlement.available() ? refused : 'Trading is unavailable. The saved transfer is retained.');
    }
    var current = purses.prepare(merchantId);
    var row = {verb:verb,count:asked.count,name:itemName,tax:tax,kept:keptWords.length ? listed(keptWords) : '',
      counted:{hold:place.bookHold,verb:verb,baseId:resolved.baseId,name:itemName,count:asked.count},
      sale:{merchantId:merchantId,actorId:actorId,verb:verb,count:asked.count,name:itemName,gold:gold}};
    if (!moved.done) {
      if (moved.accepted && typeof moved.id === 'string') {
        await_(moved.id, {merchantId:merchantId,counted:row.counted,sale:row.sale,profileId:profileId,session:originalSession,
          said:function (state) { return tradeSaid(row, gold, state ? state.purse : nextPurse); },
          released:'Your inventory changed before the trade. Nothing moved. Choose the trade again.'});
      }
      return response(moved.reason,current,moved.reason);
    }
    countTrade(row.counted); sold(row.sale);
    return response(tradeSaid(row, gold, current.purse),current);
  }

  /*
    WHAT STAFF PUT IN A TRADER OR TAKE OUT OF IT (Patrick, round four, U20:
    "Made new, in the trade log"). The gold and goods staff add are made new,
    and what they take is gone; nobody's pack is touched. Everything lands in
    one save of the trader's ledger, on the revision the page showed, or none
    of it does.
      gold    how much goes in the purse, or, under zero, comes out of it
      counts  [[shelf row, how many it holds now]]; 0 takes the row off
      add     [{name, count}], goods this trader sells
    Answers {ok, why, gold, moved}, moved being the goods that changed.
  */
  function staffChange(merchantId, reference, revision, change, caller) {
    function no(why) { return {ok:false,why:why}; }
    if (!active || typeof caller !== 'function' || caller() !== true) return no('Trading is unavailable.');
    try {
      var state = purses.prepare(merchantId);
      if (!state || state.reference !== reference || !placeOf(reference)) return no('That is not a guild trader.');
      if (state.pending) return no('A trade is finishing at this trader. Try again in a moment.');
      if ((state.revision || 0) !== revision) return no('This trader changed since you looked. Check it and save again.');
      var next = JSON.parse(JSON.stringify(state)), gold = change.gold || 0, moved = [], seen = Object.create(null);
      if (!Number.isSafeInteger(gold)) return no('That is not a whole number of gold.');
      if (COMMISSION_STATE.spendable(state) + gold < 0) return no('The purse holds only ' + COMMISSION_STATE.spendable(state) + ' gold.');
      if (state.purse + gold > MAX_GOLD) return no('The purse cannot hold that much.');
      next.purse = state.purse + gold;
      (change.counts || []).forEach(function (pair) {
        var row = next.stock[pair[0]], count = pair[1];
        if (!row || seen[pair[0]] || !Number.isInteger(count) || count < 0 || count > MAX_COUNT) throw SETTLEMENT.refusal('That count cannot be saved. Nothing changed.');
        seen[pair[0]] = true;
        if (count === row.count) return;
        moved.push({baseId:row.baseId,name:String(row.name || ''),count:count - row.count});
        row.count = count;
        if (row.entry) row.entry.count = count;
      });
      next.stock = next.stock.filter(function (row) { return row.count > 0; });
      (change.add || []).forEach(function (ask) {
        var resolved = deps.resolve ? deps.resolve(ask.name) : null;
        if (!resolved || resolved.error || !resolved.baseId || resolved.baseId === GOLD_BASE) throw SETTLEMENT.refusal((resolved && resolved.error) || 'That item is not known. Nothing changed.');
        if (!permits(reference,'sell',resolved.baseId)) throw SETTLEMENT.refusal('This trader does not sell ' + (resolved.name || ask.name) + '. Nothing changed.');
        if (!Number.isInteger(ask.count) || ask.count < 1 || ask.count > MAX_COUNT) throw SETTLEMENT.refusal('That count cannot be saved. Nothing changed.');
        next.stock = addStock(next.stock, [{baseId:resolved.baseId,count:ask.count}], resolved.name || ask.name);
        moved.push({baseId:resolved.baseId,name:resolved.name || ask.name,count:ask.count});
      });
      if (!gold && !moved.length) return {ok:true,gold:0,moved:[]};
      if (!purses.compareAndCommit(merchantId, revision, next, caller)) return no('This trader changed since you looked. Check it and save again.');
      return {ok:true,gold:gold,moved:moved};
    } catch (error) { return no(said(error,'The trader could not be saved. Nothing changed.','staff change')); }
  }

  function activate(actorId, merchantId) {
    if (!active) return fail('Trading is unavailable.');
    if (typeof deps.isTrader === 'function' && !deps.isTrader(merchantId) && !giverOf(merchantId)) return null;
    var human = world.actor(actorId);
    var profileId = human && Number(human.profileId) || 0;
    return command({
      actorId: actorId,
      profileId: profileId,
      parts: ['/merchant', (Number(merchantId) >>> 0).toString(16)]
    });
  }

  return {
    isCurrentView:isCurrentView,
    acknowledgeView: function(actorId,view) {
      sessions.forEach(function(session){
        if(session.actorId===actorId && session.id===view.sessionId) {
          session.quests=JSON.stringify(view.quests);
          session.view=viewKey(view);
          session.note=view.note;
        }
      });
    },
    command: command,
    staffChange:staffChange,
    // Whether this trader's trade lets it 'buy' or 'sell' that item.
    allows: function (reference,direction,baseId) { return permits(reference,direction,marketBase(baseId)); },
    activate: activate,
    recover: recover,
    start: function () {
      if(!settlement.available() || closed) throw new Error('Trading is unavailable.');
      active=true;
      return true;
    },
    nativeReady: function () { return settlement.available(); },
    // The settlement failed closed or was shut down: nothing trades again in this run (#4781).
    stopped: function () { return settlement.stopped(); },
    withQuestInventoryMutation: function(actorId,change) {return active ? settlement.withInventoryMutation(actorId,change) : {ok:false,why:'unavailable'};},
    withPairedInventoryMutation: function(actorId,recipientId,change) {
      return active ? settlement.withPairedInventoryMutation(actorId,recipientId,change) : {ok:false,why:'unavailable'};
    },
    questReady: function(actorId) {return active && settlement.canInventoryMutation(actorId);},
    questAdmission: function(actorId,merchantId) {
      if (!active) return null;
      // Capture before actor lookup: native callbacks must not supply a new conversation.
      var session=null,profileId;
      sessions.forEach(function(current,key) {
        if(current.actorId===actorId){session=current;profileId=key;}
      });
      if (!session || session.merchantId!==merchantId || !ownsSession(actorId,profileId,session)) return null;
      // The final transaction admission check must not invoke native callbacks.
      // Actor identity remains fenced by the quest transaction's native CAS.
      return function(){return sessionCurrent(actorId,profileId,session);};
    },
    questRole: function(merchantId) {
      if (!active) return null;
      var giver=giverOf(merchantId);
      if (giver) return giver.role;
      var state=purses.read(merchantId);
      return active && state ? permits.roleOf(state.reference) : null;
    },
    questHold: function(merchantId) {
      var giver=active && giverOf(merchantId);
      if (giver) return giver.hold;
      var state=active && purses.read(merchantId),place=state && placeOf(state.reference);
      return place && place.hold || '';
    },
    shutdown: function () { active=false; closed=true; sessions.clear(); settlement.shutdown(); },
    REACH: REACH,
    SUPPLY_COUNT: SUPPLY_COUNT,
    bookHoldOf: bookHoldOf
  };
}

/*
  WHAT EACH TRADER SOLD AND BOUGHT, for the Sales record tab on the trader's
  window, which whoever may read the trade log sees: the last SALES_KEPT finished trades and paid commissions of
  each trader, newest first. Kept by the trader's place in the plugin, which
  outlasts a load order, in private\merchant-sales.json through the engine's
  whole-file write. A record that cannot be read starts empty and says so in
  the log; the trade it was about is already settled either way.
  Each row keeps the name the trader was given at the time, and who that was
  (by: their form id and profile), so a deleted character's name can be let
  go (#10996): release(who) takes the name and who off every row of theirs,
  through the merchants' part of the release of deleted characters, which
  the NPC startup asks once this record is read.
*/
var SALES_KEPT = 40;
function createSalesBook(env) {
  var fs = require('fs'), book = Object.create(null), mp = env.mp, log = env.log || function () {};
  var nameOf = env.nameOf || function (actorId) { try { var ap = mp.get(actorId, 'appearance'); return ap && ap.name; } catch (e) { return ''; } };
  function profileOf(actorId) { try { return Number(mp.get(actorId, 'profileId')) || 0; } catch (e) { return 0; } }
  function keyOf(merchantId) { try { return String(mp.getDescFromId(merchantId)); } catch (e) { return ''; } }
  function write(whole) {
    if (!env.file || typeof mp.writeFileWhole !== 'function') return true;
    try { mp.writeFileWhole(env.file, JSON.stringify(whole)); return true; }
    catch (e) { log('trader sales record could not be written: ' + e); return false; }
  }
  if (env.file && fs.existsSync(env.file)) {
    try { Object.assign(book, JSON.parse(fs.readFileSync(env.file, 'utf8'))); }
    catch (e) { log('trader sales record could not be read and starts empty: ' + e); }
  }
  return {
    add: function (sale) {
      var key = keyOf(sale.merchantId);
      if (!key) return;
      var rows = Array.isArray(book[key]) ? book[key] : [];
      book[key] = [{at: Date.now(), who: String(nameOf(sale.actorId) || 'Somebody').slice(0, 80),
        by: {actor: Number(sale.actorId) >>> 0, profile: profileOf(sale.actorId)}, verb: sale.verb,
        count: sale.count, name: sale.name, gold: sale.gold}].concat(rows).slice(0, SALES_KEPT);
      if (env.file && typeof mp.writeFileWhole === 'function') mp.writeFileWhole(env.file, JSON.stringify(book));
    },
    read: function (merchantId) { var rows = book[keyOf(merchantId)]; return Array.isArray(rows) ? rows : []; },
    release: function (who) {
      // Let go on a copy, and kept only once it is written, so a record that
      // could not be written still names them for the part's next turn.
      var next = JSON.parse(JSON.stringify(book)), n = 0;
      Object.keys(next).forEach(function (key) {
        (Array.isArray(next[key]) ? next[key] : []).forEach(function (row) {
          var by = row && row.by;
          if (!by || typeof by !== 'object') return;
          if (who.actor(Number(by.actor) >>> 0) === true || (Number(by.profile) > 0 && who.profile(Number(by.profile)) === true)) {
            row.who = 'Somebody';
            row.by = null;
            n++;
          }
        });
      });
      if (!n) return { counts: { sales: 0 }, saved: true };
      if (!write(next)) return { counts: { sales: 0 }, saved: false };
      Object.keys(next).forEach(function (key) { book[key] = next[key]; });
      return { counts: { sales: n }, saved: true };
    }
  };
}

function installMerchantTrading(env) {
  var mp = env.mp;
  var g = env.g || globalThis;
  var log = env.log || function () {};
  var fs = require('fs');
  var path = require('path');
  var root = typeof __dirname === 'string' ? __dirname : path.dirname(__filename);
  if ('validateInventoryAdmission' in mp && typeof mp.validateInventoryAdmission === 'function') {
    try { mp.makeProperty('thornswoodBowReservation', { isVisibleByOwner:false, isVisibleByNeighbors:false, updateOwner:'', updateNeighbor:'' }); }
    catch (error) { /* This hidden property may have been registered by an earlier gamemode load. */ }
  }
  var file = path.join(root, 'data', 'merchant-traders.json');
  var doc = env.catalog || JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
  var traderIds = new Set();
  if (doc.byRef) {
    Object.keys(doc.byRef).forEach(function (ref) {
      try {
        var found = mp.getIdFromDesc(ref);
        if (found) traderIds.add(Number(found) >>> 0);
      } catch (e) {}
    });
  }
  // Who gives work and trades nothing (#9578), by the id each has in this load order.
  var givers = new Map(), giverRows = env.givers && env.givers.givers || {};
  Object.keys(giverRows).forEach(function (key) {
    var row = giverRows[key];
    var found = mp.getIdFromDesc(row.ref);
    if (found) givers.set(Number(found) >>> 0, {reference:row.ref,name:row.name,role:row.role,place:row.place,hold:row.hold});
  });
  var minted = typeof env.minted === 'function' ? env.minted : function () { return false; };
  var salesBook = env.salesBook || createSalesBook({ file: env.salesFile, mp: mp, log: log });
  var trading = createMerchantTrading({
    purses: env.purses,
    spoilage: function () { return g.__thornswoodSpoilage; },
    notice: function (profileId,line) {
      if (typeof g.__thornswoodToProfile !== 'function') throw new Error('Merchant notice delivery is unavailable.');
      g.__thornswoodToProfile(profileId,line);
    },
    minted: minted,
    log:log,
    stableForm: env.stableForm,
    // The hold's tax on what its traders pay people, to its court (docs/systems/offices.md).
    tax: {
      rate: function (hold) { return g.__thornswoodCourts ? g.__thornswoodCourts.rate(hold,'guild') : 0; },
      land: function (hold, gold, id) { return g.__thornswoodProperty.courtTax(hold,gold,'Tax on sales to guild traders','trade:'+id); },
      done: function (id) { g.__thornswoodProperty.courtTaxDone('trade:'+id); }
    },
    prices: {
      quote: function (hold, item, trader) {
        var books = g.__thornswoodBooks;
        if (!books || typeof books.guildPrice !== 'function') return { buy: null, sell: null };
        return books.guildPrice(hold, item, trader);
      },
      // Whose price it is: staff's on this trader, this hold's lists, or the mean of the others'.
      from: function (hold, item, trader) {
        var books = g.__thornswoodBooks;
        return books && typeof books.priceAt === 'function' ? books.priceAt(hold, item, trader).from : '';
      },
      catalog: function (hold, trader) {
        var books = g.__thornswoodBooks;
        if (!books || typeof books.catalog !== 'function') return [];
        return books.catalog(hold, trader);
      }
    },
    transfer: createNativeMerchantTransfer(mp),
    world: {
      actor: function (id) {
        var ai = null, desc = null, runtimeIdentity = null;
        try {
          ai = mp.getNpcAIState(id);
          // Only the player's session is pinned to a runtime identity.
          if (ai && ai.isHuman) {
            desc = mp.getDescFromId(id);
            runtimeIdentity = mp.getActorRuntimeIdentity(id);
          }
        } catch (e) { ai = null; }
        var pos = ai && Array.isArray(ai.pos) ? ai.pos.slice(0, 3) : null;
        var cell = ai ? (ai.cellOrWorld || ai.cell || null) : null;
        try {
          var p = mp.get(id, 'pos');
          if (Array.isArray(p) && p.length >= 3 && p.slice(0, 3).every(function (n) { return Number.isFinite(n); })) {
            pos = p.slice(0, 3);
          }
        } catch (e2) {}
        try {
          var c = mp.get(id, 'worldOrCellDesc');
          if (c) cell = c;
        } catch (e3) {}
        return {
          pos: pos,
          cell: cell,
          desc: desc,
          lifeGeneration: ai && ai.lifeGeneration,
          runtimeIdentity: runtimeIdentity,
          isDead: ai && ai.isDead,
          isDisabled: ai && ai.isDisabled,
          profileId: ai && ai.profileId || 0,
          isHuman: !!(ai && ai.isHuman)
        };
      },
      carry: function (id, baseId) {
        var inv = null;
        try { inv = mp.get(id, 'inventory'); } catch (e) { return 0; }
        var entries = (inv && inv.entries) || [];
        var n = 0;
        for (var i = 0; i < entries.length; i++) {
          if (entries[i] && Number(entries[i].baseId) === Number(baseId) && !minted(entries[i])) n += Number(entries[i].count) || 0;
        }
        return n;
      }
    },
    places: doc.byRef || {},
    roleTables: env.roleTables,
    commissions: env.commissions,
    baseDish: function (baseId) {
      return g.__thornswoodNeeds?.plainDishOf?.(baseId) || 0;
    },
    // What a commission pays for each good: the staff's reward prices, kept
    // with the books (#6180).
    rewards: {
      price: function (desc) {
        var books = g.__thornswoodBooks;
        if (!books || typeof books.rewardPrice !== 'function') return null;
        return books.rewardPrice(desc);
      }
    },
    commissionEligible:function(actor,gate) {
      var progression=g.__thornswoodProgression,character=g.__thornswoodCharacter;
      if(!progression||!character||!character.PROPERTY)return false;
      try {
        var rule=QUEST_ELIGIBILITY.createQuestEligibility({table:progression.TABLE,spellIds:progression.SPELL_IDS});
        var result=rule.check(rule.validate(gate),mp.get(actor,character.PROPERTY));
        return g.__thornswoodProgression===progression&&g.__thornswoodCharacter===character ? result : false;
      }catch(error){return false;}
    },
    suspended: env.suspended,
    quests: function () { return g.__thornswoodQuests; },
    rumours: function () { return g.__thornswoodDungeonRumours; },
    resolve: function (name) {
      var fn = g.__thornswoodResolveItem;
      if (typeof fn !== 'function') return null;
      return fn(name);
    },
    isTrader: function (id) { return traderIds.has(Number(id) >>> 0); },
    giver: function (id) { return givers.get(Number(id) >>> 0) || null; },
    traded: function (row) {
      var economy = g.__thornswoodEconomy;
      if (economy && typeof economy.traded === 'function') economy.traded(row);
    },
    sold: salesBook.add,
    sales: function (profileId, merchantId) {
      var staff = g.__thornswoodStaffPermissions;
      return staff && staff.allows(profileId, 'trade', 'admin') ? salesBook.read(merchantId) : undefined;
    }
  });
  var property = 'thornswoodMerchantView';
  var script = [
    '(function(){',
    '  try {',
    '    var v = ctx.value;',
    '    if (!v || typeof v !== "object") { return; }',
    '    var st = ctx.state;',
    '    if (!st) { return; }',
    '    if (st.thornswoodMerchantAt === v.at) { return; }',
    '    st.thornswoodMerchantAt = v.at;',
    '    var body = JSON.stringify(v);',
    '    var src = "(function(){try{" +',
    '      "var d=" + body + ";window.thornswoodMerchantView=d;" +',
    '      "if(window.thornswoodMerchant&&window.thornswoodMerchant.setData){window.thornswoodMerchant.setData(d);}" +',
    '      "}catch(e){}})();";',
    '    try { ctx.sp.browser.executeJavaScript(src); } catch (e) { }',
    '  } catch (e) { }',
    '})();'
  ].join('\n');
  mp.makeProperty(property, {
      isVisibleByOwner: true, isVisibleByNeighbors: false,
      updateOwner: script, updateNeighbor: ''
  });
  trading.push = function (actorId, view) {
    var payload = JSON.parse(JSON.stringify(view || { open: false }));
    payload.at = Date.now();
    if (!trading.isCurrentView(actorId,view)) return;
    try { mp.set(actorId, property, payload); }
    catch (e) { trading.shutdown(); log('merchant panel publication failed; controller revoked: ' + e); throw e; }
    trading.acknowledgeView(actorId,payload);
  };
  var timers=env.timers || (typeof setTimeout === 'function' && typeof clearTimeout === 'function' ? {setTimeout:setTimeout,clearTimeout:clearTimeout} : null);
  var alive=true, timer=null, started=false;
  var stop=trading.shutdown;
  trading.shutdown=function () {
    alive=false;
    var ownedTimer=timer;
    timer=null;
    // Revoke authority before cancellation can call back or throw.
    try {stop();}
    finally {if(ownedTimer!==null && timers) timers.clearTimeout(ownedTimer);}
  };
  function scheduleAdvance() {
    if(!alive || !timers || timer!==null) return;
    try {
      timer=timers.setTimeout(function () {timer=null;if(alive && started) advance();},1000);
    } catch(error) {trading.shutdown();throw error;}
  }
  /*
    Each second's refresh (#4781). It runs for as long as the controller
    does: recover() keeps one session's failure to that session, and closes
    every open panel once the settlement has failed closed, so the loop ends
    only here, by shutting the controller down after those closes are sent.
    Before, it stopped quietly when the settlement failed closed and left every
    open panel standing until a restart.
  */
  function advance() {
    if(!alive) return;
    try { trading.recover().forEach(function (result) {if(alive) trading.push(result.actorId,result.view);}); }
    catch(error) {
      // Only a failed publication reaches here, and push has already
      // revoked the controller and logged it.
      log('merchant recover: '+error);
      trading.shutdown();
      return;
    }
    if(!alive) return;
    if(trading.stopped()) {
      log('merchant trading stopped: the settlement failed closed, so every open panel was closed and trading waits for a restart');
      trading.shutdown();
      return;
    }
    // This checks exact save acknowledgements, never elapsed-time settlement.
    scheduleAdvance();
  }
  var start=trading.start;
  trading.start=function () {
    if(!alive) throw new Error('Trading is unavailable.');
    start();
    if(!alive) throw new Error('Trading is unavailable.');
    if(!started) {started=true;advance();}
    if(!alive || !trading.nativeReady()) throw new Error('Trading is unavailable.');
    return true;
  };
  if(trading.nativeReady()) {
    if(env.suspended===true) scheduleAdvance();
    else trading.start();
  }
  return trading;
}

module.exports = {
  agedMerchantStock: agedMerchantStock,
  createMerchantTrading: createMerchantTrading,
  createNativeMerchantTransfer: createNativeMerchantTransfer,
  createQuestTransactions: QUEST_TRANSFER.createQuestTransactions,
  actorIdentity: QUEST_TRANSFER.actorIdentity,
  targetIdentity: QUEST_TRANSFER.targetIdentity,
  installMerchantTrading: installMerchantTrading,
  createSalesBook: createSalesBook,
  bookHoldOf: bookHoldOf,
  guildSite: guildSite,
  GUILD_SITES: GUILD_SITES,
  BOOK_HOLD: BOOK_HOLD,
  GOLD_BASE: GOLD_BASE,
  REACH: REACH,
  SUPPLY_COUNT: SUPPLY_COUNT
};
const install = module.exports.installMerchantTrading;
module.exports.installMerchantTrading = function (env) {
  return install(Object.assign({ catalog: table('MERCHANT_TRADERS') }, env));
};
module.exports.prepareRoles = function (population, mp) {
  const native=MERCHANT_NATIVE.createLedgerNativeValidators(mp);
  const prepared=MERCHANT_ROLES.prepareMerchantRoleStage(population, table('MERCHANT_TRADERS'), table('MERCHANT_STAGE'), native);
  prepared.commissions=MERCHANT_COMMISSIONS.prepareCommissions(table('MERCHANT_COMMISSION_ROWS'),prepared.catalog,native);
  return prepared;
};
module.exports.createQuestFishingSources = QUEST_FISHING_SOURCES.createQuestFishingSources;
module.exports.createQuestHarvestSources = QUEST_FISHING_SOURCES.createQuestHarvestSources;
module.exports.createQuestGeodeSources = QUEST_FISHING_SOURCES.createQuestGeodeSources;
module.exports.createQuestLongfinSources = QUEST_FISHING_SOURCES.createQuestLongfinSources;
module.exports.createQuestRetrievalSources = QUEST_FISHING_SOURCES.createQuestRetrievalSources;
module.exports.createQuestItemPolicy = QUEST_ITEMS.createQuestItemPolicy;
module.exports.createQuestMammothSources = QUEST_MAMMOTH_SOURCES.createQuestMammothSources;
module.exports.orchardPlots = ORCHARD_PLOTS;
module.exports.orchardSources = function () { return table('MERCHANT_ORCHARD'); };
module.exports.createQuestOrchardSources = QUEST_FISHING_SOURCES.createQuestOrchardSources;
module.exports.huntBundles = QUEST_HUNT_BUNDLES;
module.exports.retrievalSources = function () { return table('MERCHANT_RETRIEVALS'); };
module.exports.scarceLongfin = function () { return table('MERCHANT_SCARCE_LONGFIN'); };
module.exports.scarceGeodes = function () { return table('MERCHANT_SCARCE_GEODES'); };
module.exports.scarceHarvest = function () { return table('MERCHANT_SCARCE_HARVEST'); };
module.exports.scarceFishing = function () { return table('MERCHANT_SCARCE_FISHING'); };
module.exports.createKillContracts = KILL_CONTRACTS.createKillContracts;
module.exports.sceneBudget = SCENE_BUDGET;
module.exports.expandedScenes = function () { return table('MERCHANT_KILL_SCENES'); };
module.exports.commissionRows = function () { return table('MERCHANT_COMMISSION_ROWS'); };
module.exports.createQuestEligibility = QUEST_ELIGIBILITY.createQuestEligibility;
return module.exports;
})();
// MERCHANT TRADING BUNDLE END

var QUEST_ITEM_POLICY=MERCHANT_TRADING.createQuestItemPolicy(mp);
function questItemBlocked(baseId) {
  return !QUEST_ITEM_POLICY || QUEST_ITEM_POLICY.blocked(baseId);
}

