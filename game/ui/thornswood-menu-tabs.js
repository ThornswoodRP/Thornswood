'use strict';
/*
  The Esc menu (thornswood-menu.js has the frame, thornswood-menu-kit.js what
  every page shares).

  WHICH TABS A PERSON HAS, and the group and section each stands in. A new page
  adds its tab here; its drawing goes in a file of its own.
*/
(function () {
  var K = window.thornswoodMenuKit, S = K.state;
  var officePage = K.officePage;

  /* The tabs this person has: the Office tab when the K view carries one, then the server's. */
  function tabs() {
    var out = [], o = officePage();
    if (S.character && !S.character.creating) {
      var c = S.character;
      function add(key, label, group, section, source, sub) {
        out.push({key:key,label:label,group:group,section:section,source:source,sub:sub,ready:true});
      }
      if (c.firstSteps) add('start','First steps','You','You','start','');
      if (c.identity) add('identity','Character','You','You','identity','');
      if (c.purse) add('purse','Purse','You','You','purse','');
      if (c.records) add('records','Records','You','You','records','');
      add('skill-class','Class and profession','You','Skills','class','');
      add('skill-tree','Skill tree','You','Skills','tree','');
      if (K.learningParts().length) add('skill-spells','Spells and recipes','You','Skills','learning','');
      if (c.alchemy) add('skill-alchemy','Alchemy journal','You','Skills','alchemy','');
      if (c.apprentice) add('skill-apprentice','Masters and apprentices','You','Skills','masters','');
      if (c.body) { add('skill-body','Needs','You','Body','needs',''); add('health','Health','You','Body','health',''); }
      if (c.hairDye) add('skill-hairdye','Hair dye','You','Body','dye','');
      add('skill-contracts','Contracts','You','Work and land','contracts','');
      if (Array.isArray(c.property)) add('skill-property','Claims','You','Work and land','claims','');
      if (window.thornswoodParty) { add('online','Online','People','People','online',''); add('party','Party','People','People','party-page',''); add('friends','Friends','People','People','friends',''); }
      if(S.character.dungeonStaff&&window.thornswoodDungeons)add('staff-dungeons','Dungeons','Staff','World','dungeons','');
      if(S.events&&S.events.staff)add('staff-events','Events','Staff','World','staff-events','');
      if (window.thornswoodJournal) {
        add('journal','Journal','People','People','journal','');
        if (o && o.staff && window.thornswoodJournal.escSections().indexOf('boards') >= 0) add('boards','Boards','People','People','ledgers','boards');
      }
      /* A section of Office for each business, faction or court this character is in. */
      var G = K.groups, mine = G.view();
      if (mine) {
        G.rows(false).forEach(function (row) {
          G.tabsOf(row).forEach(function (t) {
            out.push({key:'group-'+row.key+'-'+t.name,label:t.label,group:'Office',section:G.sectionOf(row),source:'group',sub:t.name,row:row.key,ready:true});
          });
        });
        if (mine.can && (mine.can.business || mine.can.faction)) out.push({key:'group-new',label:'New group',group:'Office',section:'New group',source:'group-new',ready:true});
      }
      if (c.activeQuests) add('quests','Quests','People','People','quests','');
      add('events','Events','People','People','events','');
      if (window.thornswoodHelp) add('help','Help','Help','Help','help','');
      if (window.thornswoodSettings) add('settings','Settings','Help','Help','settings','');
      if(S.character.staffWorld){[['time','Time and weather'],['spawns','Spawns'],['announcements','Announcements'],['patrols','Patrols'],['events','Events']].forEach(function(row){add('staff-'+row[0],row[1],'Staff','World','staff-world',row[0]);});}
      if(S.character.staffWorldRules===undefined?S.character.staffWorld:S.character.staffWorldRules)add('staff-npcs','World NPCs','Staff','Rules','staff-world','npcs');
      var kept = function (word) { return G.rows(true).some(function (r) { return r.key.indexOf(word + ':') === 0; }); };
      if (kept('court')) add('staff-courts','Courts','Staff','People','court-staff','');
      if (kept('book')) add('staff-groups','Businesses and factions','Staff','People','group-staff','');
      if(S.character.staffWorldRules)add('staff-guild','Merchant\'s Guild','Staff','Economy','staff-guild','');
      if(S.character.staffWorld)add('staff-economy','Activity','Staff','Economy','staff-world','economy');
      if(S.character.staffQuests)add('staff-quests','Quests','Staff','Content','staff-quests','');
    }
    if (o) {
      var hasOffice = !o.staff || ['jarls','toHold','clash','stewardOf','courtOf','guardOf'].some(function (k) {
        return Array.isArray(o[k]) && o[k].length > 0;
      });
      if (!(S.character && !S.character.creating) || hasOffice) {
        out.push({ key: 'office', label: 'Office', group:'Office',section:'Office', ready: true });
      }
      if (S.character && !S.character.creating && o.staff) {
        var pages = o.pages || [];
        ['online','down','claims','rents','progression','give','contracts','reports','record','trades','boards','loot'].forEach(function (page) {
          var t = K.STAFF_TABS[page];
          if (pages.indexOf(page) >= 0) out.push({key:t[0],label:t[1],group:'Staff',section:t[2],source:'staff-people',page:page,ready:true});
        });
        [['down','Death','Rules'],['company','Company terms','World'],['world','World move','World'],['ships','Ships','World'],
         ['carts','Carriages','World']].forEach(function (r) {
          if (o[r[0]]) out.push({key:'staff-' + r[0],label:r[1],group:'Staff',section:r[2],officeTool:r[0],ready:true});
        });
      }
    }
    var vt = S.view && Array.isArray(S.view.tabs) ? S.view.tabs : [];
    vt.forEach(function (t) { if (t && typeof t.key === 'string') out.push(Object.assign({},t,{ label:t.key==='exhaustion'&&S.character&&!S.character.creating?'Needs':t.label,group:'Staff',section:t.key==='fee-rules'?'Economy':(t.key==='server-health'||t.key==='roles')?'Server':'Rules' })); });
    return out;
  }

  K.share({tabs: tabs});
})();
