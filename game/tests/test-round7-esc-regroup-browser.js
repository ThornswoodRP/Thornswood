'use strict';
const path = require('path');
const C = require('../../tests/chrome-audio');
const scripts = ['theme','icons','skills','party','journal','help','settings','dungeons'].map(name => path.join(__dirname, '../ui/thornswood-' + name + '.js'))
  .concat(require('../../tests/fixtures/esc-menu').paths).map(C.fileUrl);
const browser = C.find();
if (!browser) { console.log('SKIP no Chrome'); console.log('0 passed, 0 failed, 1 skipped'); process.exitCode = 0; return; }
const expression = C.readText + ';(' + (function (sources) {
  var lines = [], messages = [], results = [];
  function yes(test, ok, got) { results.push([test + (ok || got === undefined ? '' : ' (' + JSON.stringify(got) + ')'), !!ok]); }
  window.skyrimPlatform = {sendMessage:function () { messages.push(Array.from(arguments)); }};
  window.thornswoodNet = {say:function (line) {lines.push(line);}};
  sources.forEach(function (url) {(0,eval)(readText(url));});
  var menu = window.thornswoodMenu;
  var skills = window.thornswoodSkills;
  skills.setData(null, {panel:{creating:false,profession:'smith',half:'weaponsmith',class:'warrior',changeChoices:{class:{used:0,cost:0},profession:{used:0,cost:0}},identity:{name:'Ada',profile:41,race:'Nord',created:Date.now()-2*86400000,trackedMs:5400000,memberships:[{kind:'faction',name:'Rangers',rank:'Member'}],offices:['Guard of Riften'],discord:{roles:['Milk Drinker','Playtester'],patron:'Milk Drinker'}},records:{fish:17,ore:8,crops:21,carcasses:4,deaths:2,lastDeath:'riften',holds:{riften:7200000}},body:{survivalPaused:true,needs:{temp:{value:42,word:'Comfortable',band:'fine',costs:{staminaRateMult:-20},fills:[]}},on:[],hurt:{wounds:[{where:'Left leg',what:'Broken',treated:'',risk:0}],ills:[]}}}});
  window.thornswoodParty.setData({me:41,online:[{me:true,p:41,name:'Ada',nearest:0},{p:42,name:'Stranger',nearest:2},{p:43,name:'Bjorn',nearest:1}],
    near:[{p:43,id:'ff000043',name:'Bjorn',friend:true}]});
  menu.open();
  function click(selector) {
    var b = document.querySelector(selector);
    if (!b) throw Error('missing ' + selector + ' ' + document.getElementById('ts-menu').innerHTML.slice(0,2500));
    b.click();
  }
  var root = document.getElementById('ts-menu');
  yes('ordinary character cannot see staff dungeons',!menu.availableTabs().some(t=>t.key==='staff-dungeons'||t.key==='staff-dungeon-builder'));
  function strangers() { return Array.from(root.querySelectorAll('button')).find(b=>/strangers/i.test(b.textContent)); }
  menu.openTab('online');strangers().click();
  yes('Mute all strangers turns it on',strangers().textContent==='Mute All Strangers'&&lines.pop()==='/mute strangers on');
  window.thornswoodParty.setData(Object.assign({},window.thornswoodParty.view(),{strangersOff:true}));strangers().click();
  yes('and it is drawn again as Strangers muted, which turns it off',strangers().textContent==='Strangers Muted'&&lines.pop()==='/mute strangers off');
  menu.setCharacter({creating:false,identity:{name:'Ada',profile:41},dungeonStaff:true});
  yes('server-authorized dungeon staff sees grouped tab',menu.availableTabs().some(t=>t.key==='staff-dungeon-builder'&&t.group==='Staff'));
  menu.openTab('staff-dungeon-builder');
  yes('one overlay mounts the existing dungeon editor and queries the server',!!root.querySelector('#ts-dungeons.esc-embedded')&&lines.includes('/dungeons esc'));
  var dt={embedded:true,open:true,staff:true,admin:true,at:2,total:1,search:'',rows:[{id:'one',name:'Old hall',tier:1,points:2,chests:1,status:'cooldown',total:2,defeated:2,cooldownEndsAt:Date.now()+60000}],detail:{id:'one',revision:2,name:'Old hall',tier:1,may:true,enabled:true,verified:true,offeredTiers:[1],points:[],chests:[],monsters:[],settings:{tier:1},progress:{status:'cooldown',total:2,defeated:2,cooldownEndsAt:Date.now()+60000}},settings:[{key:'tier',label:'Tier',min:1,max:5,integer:true}]};
  window.thornswoodDungeons.setData(dt);
  yes('embedded detail has measured progress and cooldown and actual settings',root.querySelector('#ts-dungeons').textContent.includes('2 of 2 enemies down')&&root.querySelector('[data-dungeon-end]').textContent.includes('Opens again in')&&!!root.querySelector('[name=set-tier]'));
  root.querySelector('[name=set-tier]').value='2';root.querySelector('#ts-dungeons [data-do=set]').click();
  yes('staff saves using existing revision-aware settings command',lines.some(line=>line.startsWith('/dungeons set one 2 tier=2')));
  menu.openTab('identity');
  yes('leaving dungeon tab sends close and never claims a second overlay',!root.querySelector('#ts-dungeons')&&lines.includes('/dungeons escclose')&&!messages.some(m=>m[1]==='dungeons:opened'));
  window.thornswoodDungeons.setData(dt);
  yes('late embedded response never opens a standalone menu',!window.thornswoodDungeons.isOpen());
  menu.openTab('staff-dungeon-builder');window.thornswoodDungeons.setData({embedded:true,open:false,revoked:true});
  yes('live server revocation immediately removes staff tab',!menu.availableTabs().some(t=>t.key==='staff-dungeon-builder')&&!root.querySelector('#ts-dungeons'));
  menu.setCharacter({creating:false,identity:{name:'Ada',profile:41}});
  yes('dungeon role removal removes the tab',!menu.availableTabs().some(t=>t.key==='staff-dungeon-builder'));
  var worldCharacter={creating:false,identity:{name:'Ada',profile:41},staffWorld:true,staffWorldRules:true};menu.setCharacter(worldCharacter);
  yes('authenticated world panels are grouped in Staff',menu.availableTabs().filter(t=>['staff-time','staff-economy','staff-spawns','staff-announcements'].includes(t.key)).length===4);
  menu.showAnnouncement({id:'event1',text:'Actual announcement',until:0});menu.showAnnouncement({id:'event1',text:'Repeated announcement',until:0});yes('banner receives actual text, uses status and suppresses repeated event',document.querySelector('[aria-label="Announcement from staff"]').textContent.includes('Actual announcement')&&!document.querySelector('[aria-label="Announcement from staff"]').textContent.includes('Repeated announcement'));
  menu.openTab('staff-economy');menu.setStaffWorld({profile:41,tab:'economy',allowed:true,server:'dev',economy:[{hold:'rift',activity:[{kind:'sold',items:[{name:'Bread',count:42}]}]}]});
  yes('what each hold did is Activity, beside the other Economy pages',menu.availableTabs().some(t=>t.key==='staff-economy'&&t.label==='Activity')&&!!root.querySelector('[data-section=Economy]'));
  yes('economy renders actual measured activity',root.textContent.includes('Bread')&&root.textContent.includes('42'));
  menu.openTab('staff-patrols');menu.setStaffWorld({profile:41,tab:'patrols',allowed:true,admin:true,server:'dev',patrols:{editable:true,revision:2,activeRevision:1,activeCap:3,on:true,most:3,returnMinutes:45,leash:1536,tier:null,stage:'peace',stageMost:{},stages:[{id:'peace',name:'Peace'}],roads:[{id:'pale',name:'Pale road',on:true,active:true,points:3,members:2,returnMinutes:45,leash:1536}]}});
  yes('patrol view renders existing active counts and pending settings',root.textContent.includes('Saved, counts from the next restart')&&root.textContent.includes('Pale road'));
  function typeIn(words,value){var b=root.querySelector('[aria-label="'+words+'"]');b.value=value;b.dispatchEvent(new Event('input',{bubbles:true}));}
  typeIn('Roads at once, at most',2);Array.from(root.querySelectorAll('button')).find(b=>b.textContent==='Save').click();yes('patrol limits send staged configuration and revision',lines.some(line=>line.startsWith('/staffworld patrols save 2 ')&&line.includes('"most":2')));
  menu.setStaffWorld({profile:41,tab:'patrols',allowed:true,admin:true,server:'dev',said:'Saved.',ok:true,patrols:{editable:true,revision:3,activeRevision:1,stageMost:{},stages:[],roads:[]}});
  menu.openTab('staff-npcs');menu.setStaffWorld({profile:41,tab:'npcs',allowed:true,admin:true,server:'dev',npcs:{editable:true,revision:7,kinds:[{kind:'animal:fox',role:'animal',species:'fox',placed:6,extra:0,tiers:[1],returns:[45],value:{tier:null,healthMultiplier:null,damageMultiplier:null,aggression:null,returnMinutes:null,extraCap:null}}],protected:[{role:'Ferry Operator',reference:'abc',cell:'rift'}]}});
  yes('World NPCs is a real Rules panel',menu.availableTabs().some(t=>t.key==='staff-npcs'&&t.group==='Staff')&&!!root.querySelector('[data-section=Rules]')&&root.textContent.includes('Fox'));
  typeIn('Health multiplier for fox',200);Array.from(root.querySelectorAll('button')).find(b=>b.textContent==='Save').click();
  yes('NPC save sends explicit revision and rule data',lines.some(line=>line.indexOf('/staffworld npcs save 7 animal:fox ')===0&&line.includes('"healthMultiplier":2')));
  yes('who is protected stands beside them, not editable',root.textContent.includes('Protected, Not Editable')&&/Ferry Operator1/.test(root.textContent));
  menu.setStaffWorld({profile:41,tab:'spawns',allowed:false});yes('revoked World view removes World tabs but retains independently granted Rules',!menu.availableTabs().some(t=>t.key==='staff-spawns')&&menu.availableTabs().some(t=>t.key==='staff-npcs'));
  menu.setStaffWorld({profile:41,tab:'npcs',allowed:false});yes('revoked Rules removes NPC editor independently',!menu.availableTabs().some(t=>t.key==='staff-npcs'));
  skills.setData(null, {panel:{creating:false,profession:'smith',half:'weaponsmith',class:'warrior',changeChoices:{class:{used:0,cost:0},profession:{used:0,cost:0}},identity:{name:'Ada',profile:41,race:'Nord',created:Date.now()-2*86400000,trackedMs:5400000,memberships:[{kind:'faction',name:'Rangers',rank:'Member'}],offices:['Guard of Riften'],discord:{roles:['Milk Drinker','Playtester'],patron:'Milk Drinker'}},records:{fish:17,ore:8,crops:21,carcasses:4,deaths:2,lastDeath:'riften',holds:{riften:7200000}},body:{survivalPaused:true,needs:{temp:{value:42,word:'Comfortable',band:'fine',costs:{staminaRateMult:-20},fills:[]}},on:[],hurt:{wounds:[{where:'Left leg',what:'Broken',treated:'',risk:0}],ills:[]}}}});

  yes('opening Character requests its own local portrait',messages.some(function(m){return /^menu:portrait open 41( [01]\.\d{4}){4}$/.test(m[1]);}));
  menu.setPortrait(42,true);yes('stale other character camera response cannot change the page',!root.classList.contains('portrait-live'));
  menu.setPortrait(41,true);yes('verified camera opens a transparent drag portrait beside its facts',root.classList.contains('portrait-live')&&root.querySelector('.identity-picture').tabIndex===0);
  var picture=root.querySelector('.identity-picture');picture.setPointerCapture=function(){};
  picture.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowRight'}));
  picture.dispatchEvent(new PointerEvent('pointerdown',{pointerId:77,button:0,clientX:20}));
  picture.dispatchEvent(new PointerEvent('pointermove',{pointerId:77,clientX:70}));
  picture.dispatchEvent(new PointerEvent('pointerup',{pointerId:77}));
  yes('portrait turns use accessible keys and drag without a visible turn button',messages.filter(m=>String(m[1]).startsWith('menu:portrait turn 41 ')).length>=2&&!picture.querySelector('button'));
  function wheel(by){var ev=new WheelEvent('wheel',{deltaY:by,cancelable:true,bubbles:true});picture.dispatchEvent(ev);return ev.defaultPrevented;}
  yes('the wheel brings the character closer and leaves the page where it is',wheel(-100)&&messages.some(m=>m[1]==='menu:portrait zoom 41 1.125'));
  wheel(100);var zooms=messages.filter(m=>String(m[1]).startsWith('menu:portrait zoom ')).length;wheel(100);
  yes('and back to the whole of them, no further',zooms===2&&messages.filter(m=>String(m[1]).startsWith('menu:portrait zoom ')).length===2);
  menu.openTab('records');yes('leaving Character closes the camera and restores opaque menus',messages.some(m=>m[1]==='menu:portrait close')&&!root.classList.contains('portrait-live'));
  menu.openTab('identity');menu.setPortrait(41,false);yes('unavailable old client still shows actual facts with no fake portrait',!root.classList.contains('portrait-live')&&root.textContent.includes('Ada'));

  yes('character opens for ordinary character',root.querySelector('.cols .big').textContent === 'Ada' && root.querySelector('.cols .dim').textContent.indexOf('Nord') === 0);
  yes('the character number is at the top of the menu, not under the name too',root.textContent.split('41').length === 2);
  yes('owner facts display real membership, creation age, tracked time, offices and Discord tiers', ['Rangers · Member','made ','hours played','Guard of Riften','Patron','Milk Drinker'].every(function(t){return root.textContent.includes(t);}));
  menu.openTab('records');yes('private gameplay record shows actual counters and measured hold time',root.textContent.includes('Fish caught17')&&root.textContent.includes('2 \u00b7 last in The Rift')&&root.textContent.includes('2 h'));menu.openTab('identity');
  yes('unprivileged groups omit Office and Staff',!root.querySelector('[data-group=Staff]') && !root.querySelector('[data-group=Office]'));
  click('[data-section=Skills]');
  yes('the skill pages are the menu\'s own, with no panel inside it',!root.querySelector('.esc-embedded'));
  click('[data-tab=skill-class]');
  Array.from(root.querySelectorAll('button')).find(function(b){return /^Change Class/.test(b.textContent);}).click();
  yes('changing class says what goes before anything is sent',!!root.querySelector('.menu-leave')&&!lines.some(function(l){return l.indexOf('/pick changeclass')===0;}));
  Array.from(root.querySelectorAll('.menu-leave button')).find(function(b){return b.textContent.indexOf('Hunter')===0;}).click();
  click('.menu-leave .primary');
  yes('and confirmed goes as the pick the server takes',lines.indexOf('/pick changeclass hunter')>=0);
  click('[data-section=Body]');
  yes('needs that are off are left out and temperature has its bar',root.textContent.indexOf('Hunger')<0&&root.textContent.indexOf('Warmth')>=0&&!!root.querySelector('.meter'));
  yes('current effect displays its real percentage',root.textContent.indexOf('Stamina recovery -20%') >= 0);
  click('[data-tab=health]');
  yes('health draws the owner injury summary',root.textContent.indexOf('Left leg') >= 0);
  click('[data-group=People]');
  yes('Online is the menu\'s own page, with nobody\'s panel inside it',!root.querySelector('.esc-embedded') && root.textContent.includes('3 people are on'));
  function row(name) { return Array.from(root.querySelectorAll('tr')).find(function (r) {return r.textContent.indexOf(name)===0;}); }
  function inRow(name,words) { return Array.from(row(name).querySelectorAll('button')).find(function (b) {return b.textContent.indexOf(words)===0;}); }
  function pressIn(name,words) { var b=inRow(name,words); if (!b) throw Error('no '+words+' for '+name+': '+row(name).textContent); b.click(); }
  yes('only somebody in reach can be traded with',!inRow('Stranger','Trade') && !!inRow('Bjorn','Trade'));
  Array.from(root.querySelectorAll('button')).find(function (b) {return b.textContent==='Near Me';}).click();
  yes('and Near me leaves the others out',!row('Stranger') && !!row('Bjorn'));
  pressIn('Bjorn','More');
  Array.from(root.querySelectorAll('button')).find(function (b) {return b.textContent==='Report';}).click();
  var report=root.querySelector('textarea[aria-label=Reason]');report.value='Testing the report from the roster';report.dispatchEvent(new Event('input'));root.querySelector('.menu-leave .primary').click();yes('Report sends the exact displayed character number through the existing private command',lines.includes('/report #43 Testing the report from the roster'));
  window.thornswoodParty.setData({me:41,offers:[{id:'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',kind:'friend',from:42,name:'Stranger'}]});
  yes('inbox button displays pending request count',root.querySelector('[aria-label=Inbox] .menu-badge').textContent==='1');
  click('[aria-label=Inbox]');
  yes('inbox opens under its button with the request',root.querySelector('.menu-inbox-box .req').textContent.indexOf('Stranger')===0);

  var search = root.querySelector('input[aria-label="Search"]');
  search.value='journal'; search.dispatchEvent(new Event('input'));
  yes('search results use available tabs',root.querySelector('.tab-search-results button').textContent.indexOf('Journal') === 0);
  click('.tab-search-results button');

  yes('the journal is the menu\'s own page, with no panel inside it',menu.isOpen()&&root.querySelector('[data-tab=journal]').className.indexOf('on')>=0&&!root.querySelector('.esc-embedded'));
  window.thornswoodJournal.setData({boards:{list:[{hold:'rift',where:'Riften'}]}});
  menu.setGroups({profile:41,rows:[],can:{business:true},at:1});
  yes('groups expose Office only when the server grants it',!!root.querySelector('[data-group=Office]'));
  menu.setCharacter({creating:false,identity:{name:'Ada',profile:41},activeQuests:{board:[],guild:[]}});
  yes('the boards page is staff\'s, and Quests is everybody\'s',!!root.querySelector('[data-tab=quests]')&&!root.querySelector('[data-tab=boards]'));
  var destination={title:'Hidden supply',cell:'800:Dragonborn.esm',position:[-70,40,8],map:{world:'800:Dragonborn.esm',name:'Solstheim',pos:[-70,40,8],landmarks:[{name:'Harbour',pos:[30,0]}]}};
  menu.setCharacter({creating:false,identity:{name:'Ada',profile:41},activeQuests:{board:[],guild:[Object.assign({source:'Guild',id:'supply',active:true},destination)]}});
  click('[data-tab=quests]');
  Array.from(root.querySelectorAll('button')).find(function(b){return b.textContent==='Map';}).click();
  var command=messages.find(function(m){return m[1].indexOf('menu:quest-marker {')===0;});
  var sent=command&&JSON.parse(command[1].slice('menu:quest-marker '.length));
  yes('quest sends exact remote frame and source coordinates',sent&&sent.cell===destination.cell&&sent.pos.join(',')===destination.position.join(',')&&sent.map.name==='Solstheim');
  menu.showDestinationMap(sent);
  var diagram=document.querySelector('.destination-map');
  yes('real destination diagram draws recorded landmark and target',diagram&&diagram.textContent.includes('Solstheim')&&diagram.textContent.includes('Harbour')&&diagram.textContent.includes('Hidden supply'));
  var closeMap=Array.from(diagram.querySelectorAll('button')).find(function(b){return b.textContent==='Close';});closeMap.click();
  yes('closing remote destination releases its focus',!document.querySelector('.destination-map')&&messages.some(function(m){return m[1]==='menu:map closed';}));
  menu.setOffice({staff:true});
  menu.openTab('boards');
  yes('boards have their own existing navigation surface',!!root.querySelector('#ts-journal [data-board=rift]') && !root.querySelector('#ts-journal [data-new]'));
  menu.setOffice(null);
  yes('and it goes with the staff role',!root.querySelector('[data-tab=boards]'));
  click('[data-group=Office]');
  yes('groups are out of personal journals',root.textContent.includes('New Group') && !root.querySelector('#ts-journal'));
  window.thornswoodJournal.setData(null);menu.setGroups({profile:41,rows:[],can:{},at:2});
  yes('Office is removed when its grant is removed',!root.querySelector('[data-group=Office]'));

  click('[data-group=Help]');
  click('[data-tab=settings]');
  yes('actual settings mounts',root.querySelector('#ts-settings.esc-embedded') !== null);
  click('#ts-settings [data-what=look]');
  click('#ts-settings [data-what="MenuTheme 1"]');
  yes('theme chooser requests a saved setting',messages.some(function(m){return m[1]==='settings:set MenuTheme 1';}));
  // The front hands the saved look to the theme and to Settings (settingsToPage).
  const saved = {theme:1,opacity:90,text:15,corners:4,width:1000};
  window.thornswoodTheme.set(saved);window.thornswoodSettings.setState({menuLook:saved});
  const look = getComputedStyle(root), is = function(name){return look.getPropertyValue(name).trim();};
  yes('saved look controls update the actual menu',is('--width')==='1000px' && is('--size')==='15px' &&
    is('--acc')===window.thornswoodTheme.THEMES.find(function(t){return t.id===1;}).values.acc,[is('--width'),is('--size'),is('--acc'),window.thornswoodTheme.THEMES.find(function(t){return t.id===1;}).values.acc]);
  click('#ts-settings [data-what=panels]');
  yes('each accessible tab has two initially unbound slots',root.querySelector('#ts-settings [data-what=MenuTab_identity_1]').textContent === 'Not set' &&
    root.querySelector('#ts-settings [data-what=MenuTab_identity_2]').textContent === 'Not set');
  yes('staff key binding rows are absent without a role',!root.querySelector('#ts-settings [data-what=MenuTab_gameplay_1]'));
  click('#ts-settings [data-what=MenuTab_identity_2]');
  document.dispatchEvent(new MouseEvent('mousedown',{button:1,cancelable:true}));
  yes('native middle mouse is captured for a panel key',messages.some(function(m){return m[1]==='settings:set MenuTab_identity_2 258';}));
  click('#ts-settings [data-what=MenuTab_identity_1]');
  document.dispatchEvent(new KeyboardEvent('keydown',{key:'K',keyCode:75,ctrlKey:true,shiftKey:true,cancelable:true}));
  yes('two modifiers can accompany a panel shortcut',messages.some(function(m){return m[1]==='settings:set MenuTab_identity_1 3109';}));
  click('#ts-settings [data-what=keys]');
  var field = root.querySelector('#ts-settings [data-do=listen]');
  if (field) {
    field.click();
    document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',cancelable:true}));
    yes('escaping key capture leaves Esc menu open',menu.isOpen());
  }
  var home={id:'home',name:'Breezehome',ours:true,by:'Ada',openedAge:6100};
  menu.setOffice({steward:true,stewardOf:[{hold:'whiterun',where:'Whiterun'}],door:home,buildings:[{id:'home',name:'Breezehome',hold:'whiterun',kind:'building',by:'Ada',current:true,rent:{amount:5,every:7,owed:10,due:Date.now()+86400000},owing:[]}]});
  menu.openTab('office-door');
  yes('steward door age is visible from the server measurement',/you opened its door 0:06 ago/.test(root.textContent));

  menu.setOffice({staff:true,down:{people:[],seconds:90,leastSeconds:10,mostSeconds:1800}});
  click('[data-group=Staff]');
  if (root.querySelector('[data-section=Rules]')) click('[data-section=Rules]');
  menu.setData({at:10,tabs:[{key:'server-health',label:'Server health',ready:true,via:'health'}],health:{server:'dev',uptime:7200,rssMB:400,online:2,sample:{at:Date.now(),cpu:5,loop:{p50:4,p99:9,worst:40}},connections:[{name:'Bjorn',profile:43,ping:42,loss:3}]}});
  menu.openTab('server-health');
  yes('Council server health shows actual snapshot and transport values',root.textContent.includes('400 MB')&&root.textContent.includes('42 ms')&&root.textContent.includes('3%'));
  menu.openTab('events');yes('People events opens and requests actual owner view',lines.includes('/event-v1 ["view"]'));
  var eventRow={id:'e123456789012345678901234',title:'Whiterun gathering',host:'Brenna',place:'At the gate',details:'Meet for a story',state:'open',count:1,places:20,gold:0,item:null,spot:null,revision:2,when:Date.now()+60000,until:Date.now()+3600000,mine:false,joined:false};
  function events(staff,row) { menu.setEvents({profile:41,staff:staff,hosts:[],error:'',rows:[row]}); }
  function button(words,at) { return Array.from(root.querySelectorAll('button')).filter(function (b) {return b.textContent===words;})[at||0]; }
  function choose(list,words) { var b=root.querySelector('[aria-label="'+list+'"]');b.click();Array.from(b.closest('.choice').querySelectorAll('button')).find(function(x){return x!==b&&x.textContent.trim()===words;}).click(); }
  function pressed(words) { return Array.from(root.querySelectorAll('button')).find(function (b) {return b.textContent===words;}); }
  events(false,eventRow);
  pressed('Sign Up').click();
  yes('event signup sends the exact event identity and revision',lines.includes('/event-v1 '+JSON.stringify(['signup',eventRow.id,2])));
  yes('nobody without Events in a group is offered a new one',!pressed('New Event'));
  menu.setEvents({profile:41,staff:false,hosts:[{key:'book:a',name:'The Bee'},{key:'book:b',name:'The Wasp'}],error:'',rows:[eventRow]});
  pressed('New Event').click();
  [['Name','Archery'],['Where','The market'],['What','Bring a bow.'],['Gold each','50'],['Places','4']].forEach(function (f) {
    var box=root.querySelector('[aria-label="'+f[0]+'"]');box.value=f[1];box.dispatchEvent(new Event('input'));
  });
  var host=root.querySelector('select[aria-label=By]');host.value='book:b';host.dispatchEvent(new Event('change'));
  pressed('Only the Group').click();
  yes('the form says what leaves the pack',/200 gold/.test(root.querySelector('[data-total]').textContent));
  pressed('Send to Staff').click();
  var made=JSON.parse((lines.filter(function (l) {return l.indexOf('/event-v1 ["create"')===0;}).pop()||'/event-v1 [0,{}]').slice(10))[1];
  yes('a new event names its group, who sees it, the gold and the places',made.group==='book:b'&&made.only===true&&made.staff===false&&made.title==='Archery'&&made.gold===50&&made.places===4&&made.until>made.when);
  events(true,Object.assign({},eventRow,{state:'pending',members:[],mayApprove:false}));menu.openTab('staff-events');
  yes('staff who may not approve are not offered it',!!pressed('Edit')&&!pressed('Approve'));
  events(true,Object.assign({},eventRow,{state:'pending',members:[],mayApprove:true}));
  pressed('Approve').click();yes('approved staff can publish a pending event',lines.includes('/event-v1 '+JSON.stringify(['approve',eventRow.id,2])));
  events(true,Object.assign({},eventRow,{gold:25,when:Date.now()-1000,members:[{pid:43,name:'Bjorn',came:false,place:0}]}));
  pressed('Running, 1').click();
  yes('a running event shows staff who signed up',root.textContent.includes('Bjorn #43'));
  pressed('Give the Rewards').click();
  root.querySelector('input[aria-label="Bjorn came"]').click();
  pressed('Give the Rewards').click();
  yes('nothing is paid before the question is answered',!lines.some(function (l) {return l.indexOf('/event-v1 ["reward"')===0;}));
  root.querySelector('.menu-leave .primary').click();
  yes('the rewards go to the people ticked and nobody else',lines.includes('/event-v1 '+JSON.stringify(['reward',eventRow.id,2,[[43,0]]])));
  events(false,eventRow);yes('role revocation removes staff Event page and signup identities',!root.querySelector('[data-tab=staff-events]')&&!root.textContent.includes('Bjorn #43'));
  yes('removing Council view clears the active health tab',!root.querySelector('[data-tab=server-health]')&&!root.textContent.includes('400 MB'));
  var baseTabs=[{key:'player-base',label:'Base stats',ready:true,via:'playerBase'}];
  var basePage={revision:1,error:'',fields:[{key:'health',label:'Health',min:1,max:10000},{key:'healRate',label:'Health regeneration',min:0,max:100}],global:{health:120},races:[{desc:'13746:Skyrim.esm',name:'Nord',original:{health:100,healRate:.7},value:{health:130,healRate:.7},overrides:{health:130}}]};
  menu.setData({at:12,tabs:baseTabs,playerBase:basePage});menu.openTab('player-base');
  var baseHealth=root.querySelector('input[aria-label=Health]');
  yes('Base stats reads actual global settings from server',baseHealth.value==='120'&&root.textContent.includes('Needs a newer server'));
  baseHealth.value='150';baseHealth.dispatchEvent(new Event('input'));
  choose('Race','Nord');
  yes('per-race scope retains its independent current and default values',root.querySelector('input[aria-label=Health]').value==='130'&&root.textContent.includes('100'));
  var rate=root.querySelector('input[aria-label="Health regeneration"]');rate.value='0';rate.dispatchEvent(new Event('input'));
  Array.from(root.querySelectorAll('button')).find(b=>b.textContent==='Save').click();
  var baseLine=lines.find(l=>l.startsWith('/menustaff playerbase 1 '));
  yes('Base stats saves explicit race and global changes with one revision',baseLine&&JSON.stringify(JSON.parse(decodeURIComponent(baseLine.split(' ')[3])))===JSON.stringify([['*','health',150],['13746:Skyrim.esm','healRate',0]]));
  menu.setData({at:13,tabs:baseTabs,playerBase:Object.assign({},basePage,{revision:2,global:{health:150}}),ok:true});
  yes('server receipt clears the submitted draft',root.textContent.includes('Saved')&&!root.textContent.includes('2 unsaved'));
  menu.setData({at:14,tabs:[],playerBase:null});
  yes('Base stats role loss removes the page and its values',!root.querySelector('[data-tab=player-base]')&&!root.querySelector('[aria-label=Race]'));
  var fareTabs=[{key:'fee-rules',label:'Fares and Fees',ready:true,via:'fees'}];
  var feeRules={fares:[{key:'ferry',amount:10,shares:[33,33,34]}],boards:[{hold:'windhelm',name:'Windhelm',rows:[{kind:'notice',amount:20,deleted:50}]}]};
  menu.setData({at:15,tabs:fareTabs,feeRules:feeRules});menu.openTab('fee-rules');
  var price=root.querySelector('input[aria-label="Ferry, gold"]');price.value='15';price.dispatchEvent(new Event('input'));
  Array.from(root.querySelectorAll('button')).filter(b=>b.textContent==='Save')[0].click();
  yes('fee panel saves expected fare and three actual shares',lines.includes('/menustaff fees '+encodeURIComponent(JSON.stringify(['fare','ferry',[10,33,33,34],15,[33,33,34]]))));
  menu.setData({at:16,tabs:fareTabs,feeRules:Object.assign({},feeRules,{fares:[{key:'ferry',amount:15,shares:[33,33,34]}]}),ok:true,said:'Saved.'});
  var share=root.querySelector('input[aria-label="A notice, deleted"]');share.value='25';share.dispatchEvent(new Event('input'));
  button('Save').click();
  yes('board fee sends exact hold, category and compared values',lines.includes('/menustaff fees '+encodeURIComponent(JSON.stringify(['board','windhelm','notice',20,50,20,25]))));
  menu.setData({at:17,tabs:[],feeRules:null});
  yes('fee permission loss removes the editor',!root.querySelector('[data-tab=fee-rules]')&&!root.querySelector('[aria-label=Hold]'));
  var craftingTabs=[{key:'fishing',label:'Fishing',ready:true},{key:'craftwork',label:'Gathering and cooking',ready:true}];
  var craftPages={fishing:{fields:[{key:'renew.novice',label:'Renewal',group:'Fish',unit:'seconds',min:1,max:100,step:1,def:30,value:30}]},craftwork:{fields:[{key:'mine.deposit',label:'Deposit',group:'Mining',unit:'items',min:1,max:100,step:1,def:10,value:10},{key:'farm.seedAgain',label:'Seed again',group:'Farming',unit:'hours',min:1,max:10,step:1,def:2,value:2}]}};
  menu.setData({tabs:craftingTabs,session:'craft',revision:2,at:18,pages:craftPages});
  menu.openTab('fishing');
  yes('staff Rules has one Crafting tab with only entitled subpages',root.querySelector('[data-tab=fishing]').textContent==='Crafting'&&!root.querySelector('[data-tab=craftwork]')&&!root.querySelector('[data-rule-page=Recipes]'));
  function rule(key) { return root.querySelector('[data-rule="'+key+'"]'); }
  function set(key,value) { var b=rule(key);b.value=value;b.dispatchEvent(new Event('input')); }
  click('[data-rule-page=Mining]');
  yes('Mining shows the actual rows and hides other work',!!rule('mine.deposit')&&!rule('farm.seedAgain'));
  set('mine.deposit','15');
  click('[data-rule-page=Farming]');
  set('farm.seedAgain','3');
  yes('changing subpages preserves other unsaved work values',root.textContent.includes('2 unsaved'));
  button('Reset to Defaults').click();
  yes('reset only restores the displayed work group',rule('farm.seedAgain').value==='2'&&root.textContent.includes('1 unsaved'));
  button('Save').click();
  yes('subpage save uses the real scope and revision',lines.includes('/menustaff save craftwork craft 2 mine.deposit=15'));
  menu.setData({tabs:[craftingTabs[0]],session:'craft',revision:3,at:19,pages:craftPages});
  menu.openTab('fishing');
  yes('loss of work grant removes its subpages',!root.querySelector('[data-rule-page=Mining]'));
  var combatTabs=[{key:'equipment',label:'Weapon damage',ready:false,via:'panel'},{key:'spellDamage',label:'Spell damage',ready:false,via:'panel'},{key:'combat-rules',label:'Combat rules',ready:true,via:'combatRules'}];
  menu.setData({tabs:combatTabs,session:'combat',revision:1,at:14,pages:{},combatRules:{revision:4,fields:[{key:'playerToNpc',label:'Character to NPC damage',value:100,def:100}]}});
  menu.openTab('combat-rules');
  yes('whole server combat appears under the Combat group',!!root.querySelector('[data-rule-page="Whole Server"]'));
  var combatNumber=root.querySelector('input[aria-label="Character to NPC damage, percent"]');
  combatNumber.value='80';combatNumber.dispatchEvent(new Event('input'));
  Array.from(root.querySelectorAll('button')).find(b=>b.textContent==='Save').click();
  yes('whole server settings send the correct revision and edited factor',lines.includes('/menustaff combatrules 4 '+encodeURIComponent(JSON.stringify({playerToNpc:80}))));
  menu.setData({tabs:combatTabs.slice(0,2),at:15,pages:{}});menu.openTab('equipment');
  yes('unsupported engine hides whole server controls',!root.querySelector('[data-rule-page="Whole Server"]'));
  menu.setData({tabs:[{key:'gameplay',label:'XP',ready:true}],session:'s',revision:1,at:1,pages:{gameplay:{fields:[{key:'x',label:'Multiplier',unit:'x',group:'Class',min:1,max:3,step:1,def:1,value:2}]}}});
  menu.openTab('gameplay');
  var multiplier = root.querySelector('input[aria-label="Multiplier, x"]');
  multiplier.value='3'; multiplier.dispatchEvent(new Event('input'));
  yes('staff editor flags an unsaved change',root.textContent.indexOf('1 unsaved')>=0);
  click('[data-group=You]');
  yes('navigating with changes asks before leaving',!!root.querySelector('.menu-leave'));
  root.querySelector('.menu-leave button').click();
  yes('keep editing restores the exact pending number',root.querySelector('input[aria-label="Multiplier, x"]').value==='3');
  click('[data-group=You]'); root.querySelector('.menu-leave button.tsbtn.primary').click();
  yes('confirmed discard goes to selected group',!root.querySelector('.menu-leave') && root.querySelector('[data-group=You]').className==='on');
  document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',cancelable:true}));
  yes('Escape releases the only menu claim',!menu.isOpen() && messages.some(function (m) {return m[1]==='menu:escape';}));
  window.thornswoodParty.open();
  yes('old party hotkey opens the grouped pane',menu.isOpen() && root.querySelector('[data-group=People]').className==='on');
  menu.close();
  yes('screen modules are detached and hidden after forced close',!root.querySelector('.esc-embedded') && !window.thornswoodParty.isOpen());
  return results;
}).toString() + ')(' + JSON.stringify(scripts) + ')';
// The smallest window the game offers: in Chrome's own the picture runs off the bottom, where the engine refuses it.
C.evaluate(browser,expression,45000,{width:1280,height:720}).then(function (rows) {
  rows.forEach(function (r) {console.log((r[1]?'PASS ':'FAIL ')+r[0]);});
  console.log(rows.filter(function (r) { return r[1]; }).length + ' passed, ' + rows.filter(function (r) { return !r[1]; }).length + ' failed');
  process.exitCode = rows.every(r=>r[1])?0:1;
}).catch(function (e) {console.error(e); process.exitCode=1;});
