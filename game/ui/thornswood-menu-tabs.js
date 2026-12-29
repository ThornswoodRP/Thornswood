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

  /*
    THE ORDER THEY STAND IN, as the approved drawings have it: the groups, and
    staff's sections with their tabs. What is on neither list comes after them,
    in the order it was added.
  */
  var GROUPS = ['You', 'People', 'Office', 'Help', 'Staff'];
  var STAFF = [
    ['People', ['staff-online', 'staff-who', 'staff-door', 'staff-rents', 'staff-craft', 'staff-give', 'staff-contracts', 'staff-reports', 'staff-record', 'staff-trade-log']],
    ['Rules', ['gameplay', 'exhaustion', 'staff-down', 'crafting', 'fishing', 'craftwork', 'treeRules', 'journals', 'equipment', 'spellDamage', 'combat-rules', 'staff-npcs', 'player-base']],
    ['Economy', ['fee-rules', 'staff-guild', 'staff-company', 'staff-economy']],
    ['World', ['staff-time', 'staff-carts', 'staff-spawns', 'staff-patrols', 'staff-worldevents', 'staff-world', 'staff-ships', 'staff-boards']],
    ['Content', ['staff-quests', 'staff-events', 'staff-announcements', 'staff-dungeons', 'staff-dungeon-builder', 'staff-loot']],
    ['Server', ['server-health', 'roles']]
  ];
  var PLACE = {};
  STAFF.forEach(function (s, i) { s[1].forEach(function (key, n) { PLACE[key] = {section: s[0], at: i * 100 + n}; }); });
  function placed(list) {
    list.forEach(function (t) { if (PLACE[t.key]) t.section = PLACE[t.key].section; });
    function at(t) {
      var group = GROUPS.indexOf(t.group) * 10000;
      if (t.group !== 'Staff') return group;
      var section = STAFF.map(function (s) { return s[0]; }).indexOf(t.section);
      return group + (PLACE[t.key] ? PLACE[t.key].at : section * 100 + 99);
    }
    // The order they were added settles a tie.
    return list.map(function (t, i) { return [at(t), i, t]; }).sort(function (a, b) { return a[0] - b[0] || a[1] - b[1]; }).map(function (r) { return r[2]; });
  }

  /*
    OFFICE: a section for each business, faction and court this character is in,
    with everything they may do there as a tab of it: what an office lets them do
    in a court (thornswood-menu-office.js) is in that court's, and never a section
    of its own (Patrick, 28 Dec). New group stands after them all.
  */
  function officeGroup(o) {
    var G = K.groups, mine = G.view(), all = [], sections = [], out = [];
    G.rows(false).forEach(function (row) {
      G.tabsOf(row).forEach(function (t) {
        all.push({key: 'group-' + row.key + '-' + t.name, label: t.label, group: 'Office', section: G.sectionOf(row), source: 'group', sub: t.name, row: row.key, ready: true});
      });
    });
    if (o) K.officeTabs(o).forEach(function (t) {
      var court = G.rowOf('court:' + t.hold, false);
      all.push({key: t.key, label: t.label, group: 'Office', section: court ? G.sectionOf(court) : t.court, source: 'office', sub: t.sub, view: t.view, hold: t.hold, ready: true});
    });
    all.forEach(function (t) { if (sections.indexOf(t.section) < 0) sections.push(t.section); });
    sections.forEach(function (s) { out = out.concat(G.inOrder(all.filter(function (t) { return t.section === s; }))); });
    if (mine && mine.can && (mine.can.business || mine.can.faction)) out.push({key: 'group-new', label: 'New group', group: 'Office', section: 'New group', source: 'group-new', ready: true});
    return out;
  }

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
      if(S.character.dungeonStaff&&window.thornswoodDungeons)add('staff-dungeon-builder','Dungeon builder','Staff','World','dungeons','');
      if(S.events&&S.events.staff)add('staff-events','Events','Staff','World','staff-events','');
      if (window.thornswoodJournal) {
        add('journal','Journal','People','People','journal','');
        if (o && o.staff && window.thornswoodJournal.escSections().indexOf('boards') >= 0) add('boards','Boards','People','People','ledgers','boards');
      }
      if (c.activeQuests) add('quests','Quests','People','People','quests','');
      add('events','Events','People','People','events','');
      if (window.thornswoodHelp) add('help','Help','Help','Help','help','');
      if (window.thornswoodSettings) add('settings','Settings','Help','Help','settings','');
      if(S.character.staffWorld){[['time','Time and weather'],['spawns','Spawns'],['announcements','Announcements'],['patrols','Patrols'],['dungeons','Dungeons'],['worldevents','World events']].forEach(function(row){add('staff-'+row[0],row[1],'Staff','World','staff-world',row[0]);});}
      if(S.character.staffWorldRules===undefined?S.character.staffWorld:S.character.staffWorldRules)add('staff-npcs','World NPCs','Staff','Rules','staff-world','npcs');
      var G = K.groups, kept = function (word) { return G.rows(true).some(function (r) { return r.key.indexOf(word + ':') === 0; }); };
      if (kept('court')) add('staff-courts','Courts','Staff','People','court-staff','');
      if (kept('book')) add('staff-groups','Businesses and factions','Staff','People','group-staff','');
      if(S.character.staffWorldRules)add('staff-guild','Merchant\'s Guild','Staff','Economy','staff-guild','');
      if(S.character.staffWorld)add('staff-economy','Activity','Staff','Economy','staff-world','economy');
      if(S.character.staffQuests)add('staff-quests','Quests','Staff','Content','staff-quests','');
    }
    officeGroup(o).forEach(function (t) { out.push(t); });
    if (o) {
      if (S.character && !S.character.creating && o.staff) {
        var pages = o.pages || [];
        ['online','down','claims','rents','progression','give','contracts','reports','record','trades','boards','loot'].forEach(function (page) {
          var t = K.STAFF_TABS[page];
          if (pages.indexOf(page) >= 0) out.push({key:t[0],label:t[1],group:'Staff',section:t[2],source:'staff-people',page:page,ready:true});
        });
        [['down','Death','Rules'],['company','Trading company','Economy'],['world','War stage','World'],['ships','Routes and roads','World'],
         ['carts','Carriages','World']].forEach(function (r) {
          if (o[r[0]]) out.push({key:'staff-' + r[0],label:r[1],group:'Staff',section:r[2],officeTool:r[0],ready:true});
        });
      }
    }
    var vt = S.view && Array.isArray(S.view.tabs) ? S.view.tabs : [];
    vt.forEach(function (t) { if (t && typeof t.key === 'string') out.push(Object.assign({},t,{ label:t.key==='exhaustion'&&S.character&&!S.character.creating?'Needs':t.label,group:'Staff',section:t.key==='fee-rules'?'Economy':(t.key==='server-health'||t.key==='roles')?'Server':'Rules' })); });
    if (!S.character || S.character.creating) return out;
    out = placed(out);
    // Written as titles are; a section of Office is a group's own name, which stays as they wrote it.
    out.forEach(function (t) {
      t.label = window.thornswoodTheme.title(t.label);
      if (t.source !== 'group' && t.source !== 'office') t.section = window.thornswoodTheme.title(t.section);
    });
    // Staff opens on a page with all of theirs on it, once there is more than one to pick from.
    var staff = out.filter(function (t) { return t.group === 'Staff'; });
    if (staff.length > 1) out.splice(out.indexOf(staff[0]), 0, {key: K.STAFF_FRONT, label: 'All Staff Pages', group: 'Staff', section: '', source: 'staff-front', ready: true});
    return out;
  }

  K.share({tabs: tabs});
})();
