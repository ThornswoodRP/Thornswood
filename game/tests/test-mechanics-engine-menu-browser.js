'use strict';
const path = require('path');
const C = require('../../tests/chrome-audio');
const files = require('../../tests/fixtures/esc-menu').paths.map(function (f) { return C.fileUrl(f); });
const browser = C.find();
if (!browser) { console.log('SKIP no Chrome'); console.log('0 passed, 0 failed, 1 skipped'); process.exitCode = 0; return; }
const expression = C.readText + ';(' + (async function (sources) {
  var sent = [], results = [];
  function yes(test, ok) { results.push([test, !!ok]); }
  function relay(type, request) { sent.push([type,request]); }
  window.skyrimPlatform = { sendMessage: relay };
  window.thornswoodNet = { say: function () {} };
  sources.forEach(function (source) { (0,eval)(readText(source)); });
  var tabs = [{key:'spellDamage',label:'Spell damage',ready:true,via:'panel'}, {key:'equipment',label:'Weapon damage',ready:true,via:'panel'}, {key:'crafting',label:'Recipes',ready:true,via:'panel'}];
  var menu = window.thornswoodMenu;
  function reply(type, body) { window.dispatchEvent(new CustomEvent(type,{detail:body})); }
  function select(tab) { document.querySelector('button[data-tab="'+tab+'"]').click(); }
  function last(type) { return sent.filter(function(x){return x[0]===type;}).slice(-1)[0]; }
  function clickText(selector, name) { var button = Array.from(document.querySelectorAll(selector)).find(function(x){return x.textContent.trim()===name;}); if(!button)throw Error('missing '+name); button.click(); }
  function typeField(field, value) { field.value = value; field.dispatchEvent(new Event('input',{bubbles:true})); }
  function wait() { return new Promise(function(ok){setTimeout(ok,350);}); }
  menu.setData({tabs:tabs, at:1}); menu.open();
  var spell = last('ownerPanelSpellDamageQuery');
  yes('opening the native spell tab queries its real channel', spell && typeof spell[1].requestId==='string');
  var ss={ok:true,requestId:spell[1].requestId,session:'s',revision:3,page:0,pages:1,rows:[{desc:'12fcd:Skyrim.esm',name:'Flames',editorId:'Flames',original:8,value:8}]};
  reply('ownerPanelSpellDamageState',ss);
  clickText('.op-table button','Flames');
  typeField(document.querySelector('.op-pane input[type=number]'),'12');
  clickText('.op-pane button','Save');
  var saved = last('ownerPanelSpellDamageSave'); yes('spell edit sends exact session revision and selected record',saved && saved[1].session==='s' && saved[1].expectedRevision===3 && saved[1].value===12 && saved[1].desc===ss.rows[0].desc);
  select('equipment'); await wait();
  var eq=last('ownerPanelEquipmentQuery'); yes('equipment uses opaque string request IDs matching the native protocol',eq && typeof eq[1].requestId==='string');
  reply('ownerPanelEquipmentState',{ok:true,requestId:eq[1].requestId,session:'e',revision:9,page:0,total:1,plugins:['Skyrim.esm'],rows:[{desc:'1397e:Skyrim.esm',name:'Iron Dagger',kind:'WEAP',original:4,value:4}]});
  typeField(document.querySelector('#equipment-base-value'),'7');
  clickText('.equipment-balance button','Save and apply');
  var es=last('ownerPanelEquipmentSave'); yes('weapon editor sends the chosen damage and current revision',es && es[1].value===7 && es[1].session==='e' && es[1].expectedRevision===9 && typeof es[1].requestId==='string');
  select('crafting'); await wait(); var rq=last('ownerPanelCraftingQuery');
  yes('recipe editor uses its native query channel',rq && typeof rq[1].requestId==='string');
  var row={kind:'recipe',desc:'db89e:Skyrim.esm',name:'Steel Warhammer',editorId:'Recipe',profession:'Smith',gateEditable:true,original:{enabled:true,output:'1398a:Skyrim.esm',station:'88105:Skyrim.esm',inputs:[{desc:'5ace5:Skyrim.esm',count:4}],count:1,gates:[]}}; row.value=row.original;
  reply('ownerPanelCraftingState',{ok:true,requestId:rq[1].requestId,session:'c',revision:4,page:0,total:1,rows:[row],plugins:['Skyrim.esm'],professions:['Smith'],globals:[],refs:{},history:[]});
  clickText('.ce-list button','Steel WarhammerSmith');
  typeField(document.querySelector('input[aria-label="Output count"]'),'2');
  clickText('.ce-editor button','Save and apply');
  var rs=last('ownerPanelCraftingSave'); yes('recipe editor sends edited output count and exact record version',rs && rs[1].session==='c' && rs[1].expectedRevision===4 && rs[1].value.count===2);
  menu.close(); yes('closing the Esc menu unmounts its engine editors',!menu.isOpen());
  return results;
}).toString() + ')(' + JSON.stringify(files) + ')';
C.evaluate(browser,expression,30000).then(function(rows) { for(const [what,ok] of rows) console.log((ok?'PASS ':'FAIL ')+what); console.log(rows.filter(r=>r[1]).length+' passed, '+rows.filter(r=>!r[1]).length+' failed'); process.exitCode=rows.every(r=>r[1])?0:1; }).catch(function(e){console.error(e);process.exitCode=1;});
