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
    var out = [];
    if (S.character && !S.character.creating) {
      var skills = window.thornswoodSkills;
      var available = skills && skills.escSections ? skills.escSections() : [];
      function add(key, label, group, section, source, sub) {
        out.push({key:key,label:label,group:group,section:section,source:source,sub:sub,ready:true});
      }
      if (available.indexOf('start') >= 0) add('start','First steps','You','You','skills','start');
      if (S.character.identity) add('identity','Character','You','You','identity','');
      if (S.character.records) add('records','Records','You','You','records','');
      if(S.character.purse)add('purse','Purse','You','You','purse','');
      var skillTabs = [['profession','Profession','Skills'],['class','Class','Skills'],['tree','Skill tree','Skills'],['spells','Spells','Skills'],['recipes','Recipes','Skills'],['staff','Staff spells','Skills'],['college','College','Skills'],['alchemy','Alchemy journal','Skills'],['body','Needs','Body'],['apprentice','Masters','Work and land'],['contracts','Contracts','Work and land'],['property','Claims','Work and land']];
      skillTabs.forEach(function (r) { if (available.indexOf(r[0]) >= 0) add('skill-' + r[0],r[1],'You',r[2],'skills',r[0]); });
      if (Array.isArray(S.character.health)) add('health','Health','You','Body','health','');
      if (available.indexOf('hairdye') >= 0) add('skill-hairdye','Hair dye','You','Body','skills','hairdye');
      if (window.thornswoodParty) { add('online','Online','People','People','party','online'); add('party','Party','People','People','party','party'); add('friends','Friends','People','People','party','friends'); add('inbox','Inbox','People','People','party','inbox'); }
      add('events','Events','People','People','events','');
      if(S.character.dungeonStaff&&window.thornswoodDungeons)add('staff-dungeons','Dungeons','Staff','World','dungeons','');
      if(S.events&&S.events.staff)add('staff-events','Events','Staff','World','staff-events','');
      if (window.thornswoodJournal) {
        var journalSections = window.thornswoodJournal.escSections ? window.thornswoodJournal.escSections() : ['journal'];
        add('journal','Journal','People','People','journal','journal');
        if (S.character.activeQuests) add('quests','Quests','People','People','quests','');
        if (journalSections.indexOf('boards') >= 0) add('boards','Boards','People','People','journal','boards');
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
      if (window.thornswoodHelp) add('help','Help','Help','Help','help','');
      if (available.indexOf('guides') >= 0) add('skill-guides','Guides','Help','Help','skills','guides');
      if (window.thornswoodSettings) add('settings','Settings','Help','Help','settings','');
      if(S.character.staffWorld){[['time','Time and weather'],['economy','Economy'],['spawns','Spawns'],['announcements','Announcements'],['patrols','Patrols']].forEach(function(row){add('staff-'+row[0],row[1],'Staff','World','staff-world',row[0]);});}
      if(S.character.staffWorldRules===undefined?S.character.staffWorld:S.character.staffWorldRules)add('staff-npcs','World NPCs','Staff','Rules','staff-world','npcs');
      if (S.character.contracts && Array.isArray(S.character.contracts.all)) add('staff-contracts','Contracts','Staff','People','contracts','');
      var kept = function (word) { return G.rows(true).some(function (r) { return r.key.indexOf(word + ':') === 0; }); };
      if (kept('court')) add('staff-courts','Courts','Staff','People','court-staff','');
      if (kept('book')) add('staff-groups','Businesses and factions','Staff','People','group-staff','');
      if (window.thornswoodParty && window.thornswoodParty.staffOnline && window.thornswoodParty.staffOnline()) {
        add('staff-online','Online','Staff','People','party','staff-online');
      }
    }
    var o = officePage();
    if (o) {
      var hasOffice = !o.staff || ['jarls','toHold','clash','stewardOf','courtOf','guardOf'].some(function (k) {
        return Array.isArray(o[k]) && o[k].length > 0;
      });
      if (!(S.character && !S.character.creating) || hasOffice) {
        out.push({ key: 'office', label: 'Office', group:'Office',section:'Office', ready: true });
      }
      if (S.character && !S.character.creating && o.staff) {
        [['door','Claims','People'],['craft','Progression','People'],['down','Death','Rules'],
         ['company','Company terms','World'],['world','World move','World'],['ships','Ships','World'],
         ['carts','Carriages','World'],['staffBoards','Notice boards','World'],['quests','Quests','Rules']].forEach(function (r) {
          if (o[r[0]] || (r[0] === 'door' && o.claimsStaff!==false)) out.push({key:'staff-' + r[0],label:r[1],group:'Staff',section:r[2],officeTool:r[0],ready:true});
        });
      }
    }
    var vt = S.view && Array.isArray(S.view.tabs) ? S.view.tabs : [];
    vt.forEach(function (t) { if (t && typeof t.key === 'string') out.push(Object.assign({},t,{ label:t.key==='exhaustion'&&S.character&&!S.character.creating?'Needs':t.label,group:'Staff',section:t.key==='fee-rules'?'Economy':(t.key==='server-health'||t.key==='roles')?'Server':t.key==='staff-restart'?'World':(t.key==='staff-record'||t.key==='staff-reports'||t.key==='staff-trade-log')?'People':'Rules' })); });
    return out;
  }

  K.share({tabs: tabs});
})();
