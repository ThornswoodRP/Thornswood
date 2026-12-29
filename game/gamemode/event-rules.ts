// ==== thornswood event rules ====
/*
  WHAT A CHOICE IN A WORLD EVENT'S STORY CAN ASK OF SOMEBODY (#10494).

  event-story.ts shows a choice with a rule only while the rule holds, and
  tells it the press (WHAT SOMEBODY SAYS, there). These are the rules any
  story may name. Code names no event.

    party-fits    their party may take the event's quest: enough of them, and
                  one of a faction it names (plague.ts, rightParty)
    party-unfit   it may not
    kin           they are of a faction the quest names themselves
    potion        they carry a healing potion, and the press gives one away
    no-potion     they carry none
    blessing      the press gives them a temple's rite: whatever sickness they
                  have is gone, and the plague is kept off them for a while
    volkihar      they are of the Volkihar Clan
*/
(function thornswoodEventRules() {
  'use strict';
  var g = globalThis, CLAN = 'Volkihar Clan';
  var rules = g.__thornswoodEventRules || (g.__thornswoodEventRules = {});

  function profileOf(actorId) { try { return Number(mp.get(actorId, 'profileId')) || 0; } catch (e) { return 0; } }
  function factionsOf(actorId) { var f = g.__thornswoodFactionsOf, out = typeof f === 'function' ? f(profileOf(actorId)) : []; return Array.isArray(out) ? out : []; }
  function questOf(event) { var w = g.__thornswoodWorldEvents; return w && w.questOf ? w.questOf(event) : null; }
  function fits(actorId, event) { var P = g.__thornswoodPlague; return !!P && P.rightParty(profileOf(actorId), questOf(event)); }
  /* The healing potion they would give, by form id, or 0. */
  function potionOf(actorId) {
    var hurt = g.__thornswoodHurt, inv = mp.get(actorId, 'inventory');
    var row = (inv && inv.entries || []).find(function (e) { return e && e.count > 0 && hurt.healsHealth(e.baseId); });
    return row ? row.baseId : 0;
  }

  rules['party-fits'] = { shows: function (actorId, party, event) { return fits(actorId, event); } };
  rules['party-unfit'] = { shows: function (actorId, party, event) { return !fits(actorId, event); } };
  rules.kin = { shows: function (actorId, party, event) {
    var quest = questOf(event);
    return !!quest && factionsOf(actorId).some(function (f) { return quest.factions.indexOf(f) >= 0; });
  } };
  rules.potion = { shows: function (actorId) { return potionOf(actorId) > 0; }, done: function (actorId) { takeItemById(actorId, potionOf(actorId), 1); } };
  rules['no-potion'] = { shows: function (actorId) { return !potionOf(actorId); } };
  rules.blessing = { shows: function () { return true; }, done: function (actorId) { g.__thornswoodHurt.bless(actorId); } };
  rules.volkihar = { shows: function (actorId) { return factionsOf(actorId).indexOf(CLAN) >= 0; } };
})();
// ==== end thornswood event rules ====
