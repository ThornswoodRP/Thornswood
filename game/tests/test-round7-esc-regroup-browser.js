'use strict';
const path = require('path');
const C = require('../../tests/chrome-audio');
const scripts = ['skills','party','journal','help','settings','menu'].map(name => C.fileUrl(path.join(__dirname, '../ui/thornswood-' + name + '.js')));
const browser = C.find();
if (!browser) { console.log('SKIP no Chrome'); process.exitCode = 0; return; }
const expression = C.readText + ';(' + (function (sources) {
  var lines = [], messages = [], results = [];
  function yes(test, ok) { results.push([test, !!ok]); }
  window.skyrimPlatform = {sendMessage:function () { messages.push(Array.from(arguments)); }};
  window.thornswoodNet = {say:function (line) {lines.push(line);}};
  sources.forEach(function (url) {(0,eval)(readText(url));});
  var menu = window.thornswoodMenu;
  var skills = window.thornswoodSkills;
  skills.setData(null, {panel:{creating:false,profession:'smith',half:'weaponsmith',class:'warrior',changeChoices:{class:{used:0,cost:0},profession:{used:0,cost:0}},identity:{name:'Ada',profile:41,race:'Nord',created:Date.now()-2*86400000,trackedMs:5400000,memberships:[{kind:'faction',name:'Rangers',rank:'Member'}],offices:['Guard of Riften'],discord:{roles:['Milk Drinker','Playtester'],patron:'Milk Drinker'}},records:{fish:17,ore:8,crops:21,carcasses:4,deaths:2,lastDeath:'riften',holds:{riften:7200000}},health:['Broken leg'],body:{survivalPaused:true,temp:42,tempBand:'fine',currentEffects:{staminaRateMult:-20}}}});
  window.thornswoodParty.setData({me:41,online:[{me:true,p:41,name:'Ada',nearest:0},{p:42,name:'Stranger',nearest:2},{p:43,name:'Bjorn',nearest:1}],
    near:[{p:43,id:'ff000043',name:'Bjorn',friend:true}]});
  menu.open();
  function click(selector) {
    var b = document.querySelector(selector);
    if (!b) throw Error('missing ' + selector + ' ' + document.getElementById('ts-menu').innerHTML.slice(0,2500));
    b.click();
  }
  var root = document.getElementById('ts-menu');
  yes('opening Character requests its own local portrait',messages.some(function(m){return m[1]==='menu:portrait open 41';}));
  menu.setPortrait(42,true);yes('stale other character camera response cannot change the page',!root.classList.contains('portrait-live'));
  menu.setPortrait(41,true);yes('verified camera opens a transparent drag portrait beside its facts',root.classList.contains('portrait-live')&&root.querySelector('.identity-picture').tabIndex===0);
  var picture=root.querySelector('.identity-picture');picture.setPointerCapture=function(){};
  picture.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowRight'}));
  picture.dispatchEvent(new PointerEvent('pointerdown',{pointerId:77,button:0,clientX:20}));
  picture.dispatchEvent(new PointerEvent('pointermove',{pointerId:77,clientX:70}));
  picture.dispatchEvent(new PointerEvent('pointerup',{pointerId:77}));
  yes('portrait turns use accessible keys and drag without a visible turn button',messages.filter(m=>String(m[1]).startsWith('menu:portrait turn 41 ')).length>=2&&!picture.querySelector('button'));
  menu.openTab('records');yes('leaving Character closes the camera and restores opaque menus',messages.some(m=>m[1]==='menu:portrait close')&&!root.classList.contains('portrait-live'));
  menu.openTab('identity');menu.setPortrait(41,false);yes('unavailable old client still shows actual facts with no fake portrait',!root.classList.contains('portrait-live')&&root.textContent.includes('Ada'));

  yes('character opens for ordinary character',root.textContent.indexOf('Ada') >= 0 && root.textContent.indexOf('#41') >= 0);
  yes('owner facts display real membership, creation age, tracked time, offices and Discord tiers', ['Rangers · Member','days since creation','1.5 h','Guard of Riften','Patron tier','Milk Drinker'].every(function(t){return root.textContent.includes(t);}));
  menu.openTab('records');yes('private gameplay record shows actual counters and measured hold time',root.textContent.includes('Caught from the water')&&root.textContent.includes('17')&&root.textContent.includes('Last in The Rift')&&root.textContent.includes('2.0 hours'));menu.openTab('identity');
  yes('unprivileged groups omit Office and Staff',!root.querySelector('[data-group=Staff]') && !root.querySelector('[data-group=Office]'));
  click('[data-section=Skills]');
  yes('actual skills module mounts in Esc',root.querySelector('#ts-skills.esc-embedded') !== null);
  click('[data-tab=skill-class]');
  yes('class view stays in the one menu',root.querySelector('#ts-skills.esc-embedded') !== null);
  var alternatives=Array.from(root.querySelectorAll('#ts-skills .card')).filter(function(card){return !card.classList.contains('mine');});
  alternatives[0].click();
  var changeButton=root.querySelector('#ts-skills [data-act=confirm]');
  changeButton.click();
  yes('changing class warns about the old ranks and cost before sending',root.querySelector('.menu-leave') &&
    root.querySelector('.menu-leave').textContent.indexOf('Cost: 0')>=0);
  click('.menu-leave .primary');
  yes('confirmed class change uses the new authenticated pick path',messages.some(function(m){return String(m[1]).indexOf('skills:pick changeclass ')===0;}));
  click('[data-section=Body]');
  yes('paused survival meters are omitted and temperature uses a bar',
    !root.querySelector('[aria-label=Hunger]') && !!root.querySelector('[aria-label=Temperature][aria-valuenow="42"]'));
  yes('current effect displays its real percentage',root.textContent.indexOf('Stamina recovery -20%') >= 0);
  click('[data-tab=health]');
  yes('health draws the owner injury summary',root.textContent.indexOf('Broken leg') >= 0);
  click('[data-group=People]');
  yes('actual party module mounts and skills detach',root.querySelector('#ts-party.esc-embedded') !== null && !root.querySelector('#ts-skills'));
  yes('online roster only enables direct trade for a person in reach',
    !root.querySelector('button[data-do=trade][data-who="42"]') && !!root.querySelector('button[data-do=trade][data-who=ff000043]'));
  click('button[data-do=sortnear]');
  yes('roster can sort by relative proximity',root.querySelector('#ts-party').textContent.indexOf('Bjorn') < root.querySelector('#ts-party').textContent.indexOf('Stranger'));
  root.querySelector('[data-do=report][data-who="43"]').click();var report=root.querySelector('textarea[aria-label=Reason]');report.value='Testing the report from the roster';report.dispatchEvent(new Event('input'));root.querySelector('.menu-leave .primary').click();yes('Report sends the exact displayed character number through the existing private command',lines.includes('/report #43 Testing the report from the roster'));
  window.thornswoodParty.setData({me:41,offers:[{id:'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',kind:'friend',from:42,name:'Stranger'}]});
  yes('inbox title displays pending request count',root.querySelector('.menu-inbox').textContent==='Inbox (1)');
  click('.menu-inbox');
  yes('inbox opens the actual request surface',!!root.querySelector('#ts-party .ask'));

  var search = root.querySelector('input[aria-label="Find a tab"]');
  search.value='journal'; search.dispatchEvent(new Event('input'));
  yes('search results use available tabs',root.querySelector('.tab-search-results button').textContent === 'People / Journal');
  click('.tab-search-results button');

  yes('actual journal mounts',root.querySelector('#ts-journal.esc-embedded') !== null);
  window.thornswoodJournal.setData({group:{show:true,books:[],canBusiness:true},boards:{list:[{hold:'rift',where:'Riften'}]}});
  yes('books expose Office only when the authenticated social view grants it',!!root.querySelector('[data-group=Office]'));
  click('[data-tab=boards]');
  yes('boards have their own existing navigation surface',!!root.querySelector('#ts-journal [data-board=rift]') && !root.querySelector('#ts-journal [data-new]'));
  click('[data-group=Office]');
  yes('books and ledgers move out of personal journals',!!root.querySelector('#ts-journal [data-found=business]') && !root.querySelector('#ts-journal [data-board]'));
  window.thornswoodJournal.setData(null);
  yes('Office is removed when its book grant is removed',!root.querySelector('[data-group=Office]'));

  click('[data-group=Help]');
  click('[data-tab=settings]');
  yes('actual settings mounts',root.querySelector('#ts-settings.esc-embedded') !== null);
  click('#ts-settings [data-tab=look]');
  click('#ts-settings [data-theme="1"]');
  yes('theme chooser requests a saved setting',messages.some(function(m){return m[1]==='settings:set MenuTheme 1';}));
  window.thornswoodSettings.setState({menuLook:{theme:1,opacity:90,text:15,corners:4,width:1000}});
  yes('saved look controls update the actual menu',root.style.getPropertyValue('--menu-width')==='1000px' &&
    root.style.getPropertyValue('--menu-text-size')==='15px' && root.style.getPropertyValue('--menu-acc')==='#9cc3ea');
  click('#ts-settings [data-tab=panels]');
  yes('each accessible tab has two initially unbound slots',root.querySelector('#ts-settings [data-key=MenuTab_identity_1]').textContent === 'not bound' &&
    root.querySelector('#ts-settings [data-key=MenuTab_identity_2]').textContent === 'not bound');
  yes('staff key binding rows are absent without a role',!root.querySelector('#ts-settings [data-key=MenuTab_gameplay_1]'));
  click('#ts-settings [data-key=MenuTab_identity_2]');
  document.dispatchEvent(new MouseEvent('mousedown',{button:1,cancelable:true}));
  yes('native middle mouse is captured for a panel key',messages.some(function(m){return m[1]==='settings:set MenuTab_identity_2 258';}));
  click('#ts-settings [data-key=MenuTab_identity_1]');
  document.dispatchEvent(new KeyboardEvent('keydown',{key:'K',keyCode:75,ctrlKey:true,shiftKey:true,cancelable:true}));
  yes('two modifiers can accompany a panel shortcut',messages.some(function(m){return m[1]==='settings:set MenuTab_identity_1 3109';}));
  click('#ts-settings [data-tab=keys]');
  var field = root.querySelector('#ts-settings [data-key]');
  if (field) {
    field.click();
    document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',cancelable:true}));
    yes('escaping key capture leaves Esc menu open',menu.isOpen());
  }
  menu.setOffice({steward:true,stewardOf:['whiterun'],door:{id:'home',name:'Breezehome',ours:true,by:'Ada',openedAge:6100,rent:{amount:5,every:7,owed:10}},buildings:[{id:'home',name:'Breezehome',hold:'whiterun',by:'Ada',current:true}]});
  menu.openTab('office');
  yes('steward door age is visible from the server measurement',root.querySelector('[data-office-door-age]').textContent.indexOf('0:06 ago.')>=0);

  menu.setOffice({staff:true,down:{people:[{pid:43,name:'Bjorn',where:'Riften',left:64000}],seconds:90,leastSeconds:10,mostSeconds:1800}});
  click('[data-group=Staff]');
  if (root.querySelector('[data-section=Rules]')) click('[data-section=Rules]');
  var stand = Array.from(root.querySelectorAll('button.stop')).filter(function(b){return b.textContent==='Stand up';})[0];
  stand.click();
  var reason = root.querySelector('textarea[aria-label=Reason]'), confirmation = root.querySelector('.menu-leave .primary');
  yes('stand up requires a written reason',!!reason && confirmation.disabled && !lines.some(function(line){return line.indexOf('/downstaff up')===0;}));
  reason.value='Reconnected after a fault'; reason.dispatchEvent(new Event('input')); confirmation.click();
  yes('staff reason accompanies the exact downed character',lines.includes('/downstaff up 43 Reconnected after a fault'));
  var min = root.querySelector('input[aria-label="Downed minutes"]'), sec = root.querySelector('input[aria-label="Downed seconds"]');
  yes('staff down clock shows real split fields',min && min.value==='1' && sec && sec.value==='30');
  if (min && sec) {
    min.value='2'; sec.value='15';
    sec.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter'}));
    yes('staff down clock sends seconds total',lines.includes('/downstaff seconds 135'));
    sec.value='60';
    sec.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter'}));
    yes('invalid seconds refused',!lines.includes('/downstaff seconds 180'));
  }
  window.thornswoodParty.setData({me:41,staffAdmin:true,staffOnline:[{p:41,name:'Ada',me:true},{p:43,name:'Bjorn',staff:false,account:'12345678910',discordName:'Snow Wolf',tags:['Guard','Milk Drinker'],down:true}]});
  click('[data-section=People]'); click('[data-tab=staff-online]');
  yes('staff roster has existing admin repair and heal actions',!!root.querySelector('[data-staff=repair]') && !!root.querySelector('[data-staff=heal]'));
  yes('staff-only roster renders authenticated account name, number and tags',root.textContent.includes('Snow Wolf')&&root.textContent.includes('12345678910')&&root.textContent.includes('Guard'));
  var rosterSearch=root.querySelector('[aria-label="Find character"]');rosterSearch.value='Snow Wolf';rosterSearch.dispatchEvent(new Event('input'));
  yes('staff account search finds the character',!!root.querySelector('[data-staff=ban]'));
  click('[data-staff=ban]');
  yes('ban requires duration and reason',!!root.querySelector('[aria-label=Duration]')&&root.querySelector('.menu-leave .primary').disabled);
  root.querySelector('[aria-label=Duration]').value='2h';root.querySelector('[aria-label=Reason]').value='Repeated abuse';root.querySelector('[aria-label=Reason]').dispatchEvent(new Event('input'));click('.menu-leave .primary');
  yes('confirmed ban uses the existing character-specific audited command',lines.includes('/ban #43 2h Repeated abuse'));
  click('[data-staff=stand]');root.querySelector('[aria-label=Reason]').value='Verified fault';root.querySelector('[aria-label=Reason]').dispatchEvent(new Event('input'));click('.menu-leave .primary');
  yes('stand up uses the actual numeric down command and reason',lines.includes('/downstaff up 43 Verified fault'));
  rosterSearch=root.querySelector('[aria-label="Find character"]');rosterSearch.value='';rosterSearch.dispatchEvent(new Event('input'));
  click('[data-staff=repair]');
  yes('staff repair sends the exact authorized character target',lines.includes('/repairgear for #43'));
  click('[data-staff=kick]');
  root.querySelector('textarea[aria-label=Reason]').value='Repeated disruption';
  root.querySelector('textarea[aria-label=Reason]').dispatchEvent(new Event('input'));
  click('.menu-leave .primary');
  yes('kick requires reason and sends an exact target',lines.includes('/kick #43 Repeated disruption'));
  window.thornswoodParty.setData({me:41,staffOnline:null});
  yes('privilege revocation removes staff roster',!root.querySelector('[data-tab=staff-online]'));
  click('[data-group=Staff]');
  click('[data-section=Rules]');
  menu.setOffice({staff:true,quests:{leaveSeconds:7200,rows:[{id:'cook-01',name:'Tavern order',gold:20,mode:'new',min:0,max:1000}]}});
  menu.openTab('staff-quests');
  yes('quest settings appear in role-gated Staff Rules',!!root.querySelector('input[aria-label="Quest wait hours"]'));
  var hour=root.querySelector('input[aria-label="Quest wait hours"]'),minute=root.querySelector('input[aria-label="Quest wait minutes"]');
  hour.value='3';minute.value='25';
  var saves=Array.from(root.querySelectorAll('.stop')).filter(function(x){return x.textContent==='Save';});
  saves[0].click();
  yes('quest leave duration sends exact seconds',lines.includes('/questsettings leave 12300'));
  var reward=root.querySelector('input[aria-label="Tavern order gold"]'),mode=root.querySelector('select[aria-label="Tavern order reward scope"]');
  reward.value='25';mode.value='live';saves[1].click();
  yes('quest reward sends precise id, amount and scope',lines.includes('/questsettings pay cook-01 25 live'));
  menu.setData({at:10,tabs:[{key:'server-health',label:'Server health',ready:true,via:'health'}],health:{server:'dev',uptime:7200,rssMB:400,online:2,sample:{at:Date.now(),cpu:5,loop:{p50:4,p99:9,worst:40}},connections:[{name:'Bjorn',profile:43,ping:42,loss:3}]}});
  menu.openTab('server-health');
  yes('Council server health shows actual snapshot and transport values',root.textContent.includes('400 MB')&&root.textContent.includes('42 ms')&&root.textContent.includes('3% packet loss'));
  menu.openTab('events');yes('People events opens and requests actual owner view',lines.includes('/event-v1 ["view"]'));
  var eventRow={id:'e123456789012345678901234',title:'Whiterun gathering',host:'Brenna',place:'At the gate',details:'Meet for a story',state:'open',count:1,revision:2,when:Date.now()+60000,mine:false,joined:false};
  menu.setEvents({profile:41,staff:false,canHost:false,at:1,rows:[eventRow]});
  var joinEvent=Array.from(root.querySelectorAll('button')).find(b=>b.textContent==='Sign up');joinEvent.click();
  yes('event signup sends the exact event identity and revision',lines.includes('/event-v1 '+JSON.stringify(['signup',eventRow.id,2])));
  menu.setEvents({profile:41,staff:true,canHost:true,at:2,rows:[Object.assign({},eventRow,{state:'pending'})]});menu.openTab('staff-events');
  var approveEvent=Array.from(root.querySelectorAll('button')).find(b=>b.textContent==='Approve');approveEvent.click();yes('approved staff can publish a pending event',lines.includes('/event-v1 '+JSON.stringify(['approve',eventRow.id,2])));
  menu.setEvents({profile:41,staff:true,canHost:true,at:3,rows:[Object.assign({},eventRow,{state:'closed',when:Date.now()-1000,members:[{pid:43,name:'Bjorn'}]})]});
  yes('staff events renders the authenticated signup list with reward controls',root.textContent.includes('Bjorn #43')&&Array.from(root.querySelectorAll('button')).some(b=>b.textContent==='Reward'));
  menu.setEvents({profile:41,staff:false,canHost:false,at:4,rows:[eventRow]});yes('role revocation removes staff Event page and signup identities',!root.querySelector('[data-tab=staff-events]')&&!root.textContent.includes('Bjorn #43'));
  var recordTabs=[{key:'staff-record',label:'Record',ready:true,via:'record'}];
  menu.setData({at:10.1,tabs:recordTabs});menu.openTab('staff-record');
  yes('staff record requests the selected period',lines.includes('/menustaff record 7'));
  menu.setData({at:10.2,tabs:recordTabs,record:{days:7,rows:[{at:new Date().toISOString(),by:'Aela',byProfile:41,did:'warn',who:'Bjorn',whoProfile:43,why:'Repeated disturbance'},{at:new Date().toISOString(),by:'Aela',byProfile:41,did:'freeze',who:'Brenna',whoProfile:44,why:'Scene'}]}});
  var recordSearch=root.querySelector('input[aria-label="Find a person"]');recordSearch.value='#43';recordSearch.dispatchEvent(new Event('input'));
  yes('staff records filter by numeric target and actual record fields',root.textContent.includes('Repeated disturbance')&&!root.textContent.includes('Brenna'));
  var period=root.querySelector('select[aria-label="Record period"]');period.value='30';period.dispatchEvent(new Event('change'));
  yes('changing the period requests retained server records',lines.includes('/menustaff record 30'));
  var recordPid=root.querySelector('input[aria-label="Online character record number"]');recordPid.value='43';Array.from(root.querySelectorAll('button')).find(x=>x.textContent==='Read').click();
  yes('staff requests an exact online character number for personal records',lines.includes('/menustaff characterrecord #43'));
  menu.setData({at:10.3,tabs:recordTabs,personalRecord:{name:'Bjorn',profile:43,data:{fish:45,ore:2,crops:3,carcasses:4,potions:2,sold:5,saleGold:30,stallSold:8,stallGold:60,deaths:1,holds:{riften:7200000}}}});
  yes('staff sees owner gameplay counters only when server responds',root.textContent.includes('Bjorn #43')&&root.textContent.includes('45'));
  yes('the actual native counters show private sales and potion output',root.textContent.includes('Things sold directly')&&root.textContent.includes('30 gold received')&&root.textContent.includes('Potions and poisons made'));
  yes('private stall sale earnings remain independently labelled',root.textContent.includes('Things sold from stalls')&&root.textContent.includes('60 gold earned'));
  var reportsTab=[{key:'staff-reports',label:'Reports',ready:true,via:'reports'}];menu.setData({at:10.4,tabs:reportsTab});menu.openTab('staff-reports');yes('Staff Reports requests private authorized case view',lines.includes('/menustaff reports view'));
  menu.setData({at:10.5,tabs:reportsTab,reports:{rows:[{id:'ireport',kind:'report',state:'new',name:'Brenna',profile:43,title:'Agreed test report',target:'Bjorn',targetProfile:99,cell:'Riften',pos:[1,2,3],at:Date.now(),revision:0,nearbyChat:[{at:Date.now(),name:'Bjorn',profile:99,text:'Evidence from relay'}]}]}});
  root.querySelectorAll('button').forEach(btn=>{if(btn.textContent==='Take it')btn.click();});yes('taking a report sends exact id and revision',lines.includes('/menustaff reports claim ireport 0')&&root.textContent.includes('Evidence from relay'));
  menu.setData({at:11,tabs:[],health:null});yes('staff role loss clears old report content',!root.querySelector('[data-tab=staff-reports]')&&!root.textContent.includes('Evidence from relay'));

  yes('role removal discards prior staff record in active page',!root.querySelector('[data-tab=staff-record]')&&!root.textContent.includes('Repeated disturbance'));
  yes('removing Council view clears the active health tab',!root.querySelector('[data-tab=server-health]')&&!root.textContent.includes('400 MB'));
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
  yes('old party hotkey opens the grouped pane',menu.isOpen() && root.querySelector('#ts-party.esc-embedded'));
  menu.close();
  yes('screen modules are detached and hidden after forced close',!root.querySelector('.esc-embedded') && !window.thornswoodParty.isOpen());
  return results;
}).toString() + ')(' + JSON.stringify(scripts) + ')';
C.evaluate(browser,expression,45000).then(function (rows) {
  rows.forEach(function (r) {console.log((r[1]?'PASS ':'FAIL ')+r[0]);});
  process.exitCode = rows.every(r=>r[1])?0:1;
}).catch(function (e) {console.error(e); process.exitCode=1;});
