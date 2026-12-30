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
